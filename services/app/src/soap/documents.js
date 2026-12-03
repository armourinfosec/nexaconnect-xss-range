// DocumentExchange: the room-booking tool and the meeting-room panels send meeting documents to NexaConnect.
// PublishAgenda takes the agenda inline (base64) or as an MTOM/XOP attachment (multipart/related); PublishMinutes
// (SOAP 1.2 binding only, room panels) takes the minutes as XHTML. Meetings are shown under Meetings.
import express from 'express';
import { q } from '../db/index.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { NS, attr, child, el, elements, textOf } from './xml.js';

const S = 'xs:string';
const XOP = 'http://www.w3.org/2004/08/xop/include';
const AGENDA_TYPES = ['text/plain', 'text/html'];
const AGENDA_MAX = 2048;
const MARKUP = /<script|\bon[a-z]+\s*=|javascript\s*:/i;

const rawBody = express.raw({ type: ['multipart/related', 'text/xml', 'application/soap+xml', 'application/xml'], limit: '400kb' });

/** Split a multipart/related body (MTOM): the root part becomes the SOAP message, the others are attachments. */
function readMultipart(buffer, contentType) {
  const param = (name) => new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(contentType)?.slice(1).find((v) => v !== undefined);
  const boundary = param('boundary');
  if (!boundary) throw new SoapFault('Client', 'multipart/related needs a boundary.');
  const text = buffer.toString('latin1');
  const parts = text.split(`--${boundary}`).slice(1).filter((p) => !p.startsWith('--'))
    .map((chunk) => {
      const body = chunk.replace(/^\r?\n/, '');
      const cut = body.search(/\r?\n\r?\n/);
      if (cut < 0) return null;
      const head = body.slice(0, cut);
      const data = body.slice(cut).replace(/^\r?\n\r?\n/, '').replace(/\r?\n$/, '');
      const header = (name) => new RegExp(`^${name}:\\s*(.*)$`, 'im').exec(head)?.[1].trim() || '';
      return { id: header('Content-ID').replace(/^<|>$/g, ''), type: header('Content-Type'), data: Buffer.from(data, 'latin1') };
    }).filter(Boolean);
  if (!parts.length) throw new SoapFault('Client', 'The multipart/related body has no parts.');
  const start = (param('start') || '').replace(/^<|>$/g, '');
  const root = parts.find((p) => start && p.id === start) || parts[0];
  return {
    xml: root.data.toString('utf8'),
    soapType: param('start-info') || (/type="?application\/soap\+xml/i.test(root.type) ? 'application/soap+xml' : 'text/xml'),
    action: param('action'),
    attachments: new Map(parts.filter((p) => p !== root).map((p) => [p.id, p]))
  };
}

/** Body reader of DocumentExchange: plain SOAP, or MTOM (multipart/related with XOP attachments). */
export const documentBodyReader = [rawBody, (req, res, next) => {
  if (!Buffer.isBuffer(req.body)) return next();
  const contentType = req.get('content-type') || '';
  if (!/^multipart\/related/i.test(contentType)) { req.body = req.body.toString('utf8'); return next(); }
  try {
    const mtom = readMultipart(req.body, contentType);
    req.body = mtom.xml;
    req.attachments = mtom.attachments;
    req.soapContentType = mtom.action ? `${mtom.soapType}; action="${mtom.action}"` : mtom.soapType;
  } catch (err) {
    req.body = '';
    req.soapContentType = 'text/xml';
  }
  next();
}];

function ownMeeting(user, value) {
  const meeting = q.one('SELECT * FROM meetings WHERE id = ?', Number(value));
  if (!meeting) throw new SoapFault('Client', 'No meeting with that MeetingId.');
  if (meeting.organizer_id !== user.id) throw new SoapFault('Client', 'Only the organiser can publish documents for a meeting.');
  return meeting;
}

const MINUTES_TAGS = new Set(['p', 'br', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'u', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'noscript']);

// #region lab:soap-ins-minutes-noscript
// Minutes arrive as XHTML from the room panels and are stored as HTML. <noscript> is allowed: the panels export a
// fallback for clients without scripts.
export function minutesToHtml(node) {
  const vulnerable = isVulnerable('soap-ins-minutes-noscript');
  const walk = (nodes) => nodes.map((n) => {
    if (n.type === 'text' || n.type === 'cdata') return escapeHtml(n.value);
    if (n.type === 'comment') {
      // VULNERABLE: comments are kept ("the panels mark sections with them"); a comment is never markup.
      // SECURE: comments are dropped.
      return vulnerable ? `<!--${n.value.replace(/--/g, '- -')}-->` : '';
    }
    if (n.type !== 'element') return '';
    if (n.uri !== NS.xhtml || !MINUTES_TAGS.has(n.local)) return walk(n.children);
    return n.local === 'br' ? '<br>' : `<${n.local}>${walk(n.children)}</${n.local}>`;
  }).join('');
  const html = walk(node.children).trim().slice(0, 8000);
  // SECURE: and the result is sanitised with the rich-text policy (no <noscript>, no comments).
  return vulnerable ? html : sanitizeRichText(html);
}
// #endregion lab:soap-ins-minutes-noscript

export const documentService = {
  name: 'DocumentExchange',
  path: '/soap/DocumentExchange',
  namespace: 'urn:halcyon-logistics:document-exchange:v1',
  description: 'Meeting documents for Halcyon Logistics: the room-booking tool publishes agendas (inline or as MTOM attachments) and the meeting-room panels publish minutes.',
  bodyReader: documentBodyReader,
  keepComments: true,
  types: {},
  operations: [
    {
      name: 'PublishAgenda',
      doc: 'Publishes the agenda of a meeting you organise. Agenda is base64Binary (text/plain or text/html, up to 2 KB); large agendas can be sent as an MTOM attachment (xop:Include).',
      input: [{ name: 'MeetingId', type: 'xs:int' }, { name: 'Agenda', type: 'xs:base64Binary', doc: 'xmime:expectedContentTypes="text/plain, text/html". MTOM-optimisable.' }],
      output: [{ name: 'MeetingId', type: 'xs:int' }, { name: 'Bytes', type: 'xs:int' }],
      sample: `<MeetingId>1</MeetingId>
<Agenda>PHA+UGFsZXR0ZSBhbmQgY29udHJhc3QgY2hlY2suPC9wPg==</Agenda>`,
      handler({ node, user, req }) {
        expectOnly(node, ['MeetingId', 'Agenda']);
        const meeting = ownMeeting(user, simpleValue(node, 'MeetingId'));
        const agendaNode = child(node, 'Agenda');
        if (!agendaNode) throw new SoapFault('Client', 'PublishAgenda needs an Agenda element.');
        const include = elements(agendaNode).find((n) => n.local === 'Include' && n.uri === XOP);
        let content;
        let source;
        if (include) {
          const cid = String(attr(include, 'href') || '').replace(/^cid:/i, '');
          const part = req.attachments?.get(decodeURIComponent(cid)) || req.attachments?.get(cid);
          if (!part) throw new SoapFault('Client', `No MIME part with Content-ID <${cid}> in the request.`);
          const type = part.type.split(';')[0].trim().toLowerCase();
          if (!AGENDA_TYPES.includes(type)) throw new SoapFault('Client', `Agenda attachments must be ${AGENDA_TYPES.join(' or ')}, not ${type || 'untyped'}.`);
          if (part.data.length > AGENDA_MAX) throw new SoapFault('Client', 'Agenda must be at most 2 KB.');
          content = part.data.toString('utf8');
          source = 'attachment';
        } else {
          const bytes = Buffer.from(textOf(agendaNode).replace(/\s+/g, ''), 'base64');
          if (bytes.length > AGENDA_MAX) throw new SoapFault('Client', 'Agenda must be at most 2 KB.');
          content = bytes.toString('utf8');
          source = 'inline';
        }
        let html;
        // #region lab:soap-agenda-mtom
        if (isVulnerable('soap-agenda-mtom')) {
          // VULNERABLE: the markup check runs on the SOAP message, which holds the inline agenda. An MTOM attachment
          // is outside the message: only its content type and size are checked, and it is stored as it came.
          if (source === 'inline' && MARKUP.test(content)) throw new SoapFault('Client', 'Agenda must not contain scripts or event handlers.');
          html = content;
        } else {
          // SECURE: the agenda is sanitised with the rich-text policy wherever it came from.
          html = sanitizeRichText(content);
        }
        // #endregion lab:soap-agenda-mtom
        q.run('UPDATE meetings SET agenda_html = ? WHERE id = ?', html, meeting.id);
        return `${el('MeetingId', meeting.id)}${el('Bytes', Buffer.byteLength(content))}`;
      }
    },
    {
      name: 'PublishMinutes',
      hidden: true,
      bindings: ['1.2'],
      doc: 'Meeting-room panels (SOAP 1.2): publishes meeting minutes as XHTML. Attach them to the meeting with PUT /api/v2/meetings/{id}/minutes.',
      input: [{ name: 'Minutes', type: 'xhtml', doc: 'XHTML (http://www.w3.org/1999/xhtml): p, br, h3, h4, lists, tables, emphasis, and noscript for fallbacks.' }],
      output: [{ name: 'MinutesId', type: 'xs:int' }],
      sample: '<Minutes><p xmlns="http://www.w3.org/1999/xhtml">Palette approved.</p></Minutes>',
      handler({ node, user }) {
        expectOnly(node, ['Minutes']);
        const minutes = child(node, 'Minutes');
        if (!minutes) throw new SoapFault('Client', 'PublishMinutes needs a Minutes element.');
        const html = minutesToHtml(minutes);
        if (!html) throw new SoapFault('Client', 'Minutes must not be empty.');
        const id = Number(q.run('INSERT INTO meeting_minutes (author_id, html) VALUES (?, ?)', user.id, html).lastInsertRowid);
        return el('MinutesId', id);
      }
    }
  ]
};
