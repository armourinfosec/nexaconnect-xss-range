// HelpdeskSync: the carrier partners' helpdesks raise partner tickets in NexaConnect and reply to them (SOAP). Every
// request passes the edge rules first (helpdeskBodyReader); partner tickets are listed under Support › Partner
// tickets.
import express from 'express';
import { q } from '../db/index.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { edgeBlock } from '../lib/edge-rules.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { child, el } from './xml.js';

const S = 'xs:string';

// Edge rules for HelpdeskSync: every way XML can spell markup inside a ticket or reply field.
const FIELD = /<(?:[\w.-]+:)?(Partner|Subject|Description|Author|Body|Signature)\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?\1\s*>/g;
const XML_MARKUP = [/<!\[CDATA\[/i, /&lt;/i, /&#0*60;/, /&#x0*3c;/i, /\bon[a-z]+\s*=/i, /javascript\s*:/i];
export function edgeFindsMarkup(text) {
  for (const m of String(text).matchAll(FIELD)) if (XML_MARKUP.some((re) => re.test(m[2]))) return true;
  return false;
}

function charsetOf(req) {
  return (/;\s*charset\s*=\s*"?([\w.:-]+)"?/i.exec(req.get('content-type') || '')?.[1] || 'utf-8').toLowerCase();
}
function decodeBody(buffer, charset) {
  try { return new TextDecoder(charset).decode(buffer); } catch { return null; }
}

const rawXml = express.raw({ type: ['text/xml', 'application/soap+xml', 'application/xml'], limit: '200kb' });

/** Body reader of HelpdeskSync: the edge rules, then the text the SOAP stack parses. */
export const helpdeskBodyReader = [rawXml, (req, res, next) => {
  if (!Buffer.isBuffer(req.body)) return next();
  let text;
  // #region lab:soap-helpdesk-utf16
  if (isVulnerable('soap-helpdesk-utf16')) {
    // VULNERABLE: the edge inspects the request bytes as they arrive, read as ASCII-compatible text. The SOAP stack
    // then decodes the body in the charset the Content-Type names: in UTF-16 every character is two bytes, and none
    // of the patterns the edge looks for appears in the bytes.
    if (edgeFindsMarkup(req.body.toString('latin1'))) return edgeBlock(res);
    text = decodeBody(req.body, charsetOf(req));
  } else {
    // SECURE: decode once, in the declared charset, and inspect the text the service will parse.
    text = decodeBody(req.body, charsetOf(req));
    if (text !== null && edgeFindsMarkup(text)) return edgeBlock(res);
  }
  // #endregion lab:soap-helpdesk-utf16
  req.body = text === null ? '' : text;
  next();
}];

const plain = (field, value, max) => {
  if (value.length > max || /[<>]/.test(value)) throw new SoapFault('Client', `${field} must be plain text of at most ${max} characters.`);
  return value;
};

export const partnerTicketNumber = (id) => `PT-${1000 + Number(id)}`;

export const helpdeskService = {
  name: 'HelpdeskSync',
  path: '/soap/HelpdeskSync',
  namespace: 'urn:halcyon-logistics:helpdesk-sync:v1',
  description: 'Partner helpdesk sync for Halcyon Logistics: carrier partners raise partner tickets in NexaConnect from their own helpdesk tools and reply to them.',
  bodyReader: helpdeskBodyReader,
  types: {
    PartnerTicket: [
      { name: 'Partner', type: S, doc: 'The partner company, up to 60 characters.' },
      { name: 'Subject', type: S, doc: 'Up to 120 characters.' },
      { name: 'Description', type: S, min: 0, doc: 'Plain text, up to 2000 characters.' }
    ],
    PartnerReply: [
      { name: 'TicketId', type: 'xs:int' },
      { name: 'Author', type: S, doc: 'Name of the partner agent, up to 60 characters.' },
      { name: 'Body', type: S, doc: 'Plain text, up to 2000 characters.' },
      { name: 'Signature', type: S, min: 0, doc: 'The partner agent\'s signature, up to 300 characters, shown under the reply. HTML is encoded. Placeholders are filled in on the ticket page: {{ ticket.number }}, {{ ticket.subject }}, {{ ticket.partner }}.' }
    ],
    ArrayOfTicketSummary: [{ name: 'Ticket', type: 'tns:TicketSummary', min: 0, max: 'unbounded' }],
    TicketSummary: [{ name: 'TicketId', type: 'xs:int' }, { name: 'Number', type: S }, { name: 'Partner', type: S }, { name: 'Subject', type: S }]
  },
  operations: [
    {
      name: 'SubmitPartnerTicket',
      doc: 'Raises a partner ticket in NexaConnect. It is listed under Support › Partner tickets.',
      input: [{ name: 'Ticket', type: 'tns:PartnerTicket' }],
      output: [{ name: 'TicketId', type: 'xs:int' }, { name: 'Number', type: S }],
      sample: `<Ticket>
  <Partner>Brightline Freight</Partner>
  <Subject>Proof of delivery missing for 3 shipments</Subject>
  <Description>The PODs were uploaded on Monday.</Description>
</Ticket>`,
      handler({ node, user }) {
        expectOnly(node, ['Ticket']);
        const t = child(node, 'Ticket');
        if (!t) throw new SoapFault('Client', 'SubmitPartnerTicket needs a Ticket element.');
        expectOnly(t, ['Partner', 'Subject', 'Description']);
        const partner = plain('Partner', simpleValue(t, 'Partner').trim(), 60);
        const subject = simpleValue(t, 'Subject').trim();
        if (!partner || !subject) throw new SoapFault('Client', 'Partner and Subject are required.');
        if (subject.length > 120) throw new SoapFault('Client', 'Subject must be at most 120 characters.');
        const description = plain('Description', simpleValue(t, 'Description').trim(), 2000);
        const id = Number(q.run('INSERT INTO partner_tickets (submitted_by, partner, subject, description) VALUES (?, ?, ?, ?)', user.id, partner, subject, description).lastInsertRowid);
        return `${el('TicketId', id)}${el('Number', partnerTicketNumber(id))}`;
      }
    },
    {
      name: 'ListPartnerTickets',
      doc: 'Lists the partner tickets, newest first.',
      input: [],
      output: [{ name: 'Tickets', type: 'tns:ArrayOfTicketSummary' }],
      sample: '',
      handler({ node }) {
        expectOnly(node, []);
        const rows = q.all('SELECT * FROM partner_tickets ORDER BY id DESC LIMIT 100');
        return `<Tickets>${rows.map((t) => `<Ticket>${el('TicketId', t.id)}${el('Number', partnerTicketNumber(t.id))}${el('Partner', t.partner)}${el('Subject', t.subject)}</Ticket>`).join('')}</Tickets>`;
      }
    },
    {
      name: 'AddPartnerReply',
      hidden: true,
      doc: 'Adds a reply from the partner\'s helpdesk to a partner ticket, with the partner agent\'s signature.',
      input: [{ name: 'Reply', type: 'tns:PartnerReply' }],
      output: [{ name: 'ReplyId', type: 'xs:int' }],
      sample: `<Reply>
  <TicketId>1</TicketId>
  <Author>Lena Hoff (Brightline Freight)</Author>
  <Body>The tracking numbers are attached.</Body>
  <Signature>Lena Hoff · Brightline Freight support · ticket {{ ticket.number }}</Signature>
</Reply>`,
      handler({ node, user }) {
        expectOnly(node, ['Reply']);
        const r = child(node, 'Reply');
        if (!r) throw new SoapFault('Client', 'AddPartnerReply needs a Reply element.');
        expectOnly(r, ['TicketId', 'Author', 'Body', 'Signature']);
        const ticket = q.one('SELECT id FROM partner_tickets WHERE id = ?', Number(simpleValue(r, 'TicketId')));
        if (!ticket) throw new SoapFault('Client', 'No partner ticket with that TicketId.');
        const author = plain('Author', simpleValue(r, 'Author').trim(), 60);
        const body = plain('Body', simpleValue(r, 'Body').trim(), 2000);
        if (!author || !body) throw new SoapFault('Client', 'Author and Body are required.');
        const signature = simpleValue(r, 'Signature').trim();
        if (signature.length > 300) throw new SoapFault('Client', 'Signature must be at most 300 characters.');
        // Signatures are stored HTML-encoded (both builds); the ticket page fills in their placeholders.
        const id = Number(q.run('INSERT INTO partner_replies (ticket_id, submitted_by, author, body, signature_html) VALUES (?, ?, ?, ?, ?)',
          ticket.id, user.id, author, body, escapeHtml(signature)).lastInsertRowid);
        return el('ReplyId', id);
      }
    }
  ]
};
