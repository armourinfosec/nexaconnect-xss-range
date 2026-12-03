// CalendarSync: the legacy calendar service (SOAP). Desktop calendar connectors use the SOAP 1.1 binding; the
// meeting-room panels use the SOAP 1.2 binding. Events it stores are shown on the Calendar page.
import crypto from 'node:crypto';
import { q } from '../db/index.js';
import { safeUrl } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { descriptionToHtml } from './xhtml.js';
import { child, childrenNamed, el } from './xml.js';

const S = 'xs:string';
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

function dateTime(field, value) {
  const text = String(value ?? '').trim();
  const time = DATE_TIME.test(text) ? new Date(text) : null;
  if (!time || Number.isNaN(time.getTime())) throw new SoapFault('Client', `${field} must be an xs:dateTime with a time zone, for example 2026-12-15T09:30:00Z.`);
  return time.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// #region lab:soap12-meeting-link
// Meeting links are shown as the "Join" link of the event on the Calendar page.
function meetingUrlFor(value, binding) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  if (binding.version === '1.2' && isVulnerable('soap12-meeting-link')) {
    // VULNERABLE: the SOAP 1.2 binding was added for the meeting-room panels, which "always send valid links",
    // so this path stores the value as it came. Only requests on the SOAP 1.1 binding have their scheme checked.
    return text.slice(0, 500);
  }
  // SECURE: every binding runs the same check — an absolute https:// URL.
  const url = safeUrl(text, { allowRelative: false, schemes: ['https:'] });
  if (!url) throw new SoapFault('Client', 'MeetingUrl must be an absolute https:// URL.');
  return url.slice(0, 500);
}
// #endregion lab:soap12-meeting-link

function eventSummaryXml(e) {
  return `<Event>${el('EventId', e.id)}${el('Uid', e.uid)}${el('Subject', e.subject)}${el('StartsAt', e.starts_at)}${el('EndsAt', e.ends_at)}${el('Location', e.location)}${el('MeetingUrl', e.meeting_url)}${el('Organizer', e.handle)}</Event>`;
}

export const calendarService = {
  name: 'CalendarSync',
  path: '/soap/CalendarSync',
  namespace: 'urn:halcyon-logistics:calendar-sync:v2',
  description: 'Legacy calendar sync for Halcyon Logistics: desktop calendar connectors (SOAP 1.1) and meeting-room panels (SOAP 1.2) publish events to the NexaConnect calendar.',
  types: {
    Event: [
      { name: 'Uid', type: S, min: 0, doc: 'Your system\'s id for the event; publishing the same Uid again updates the event.' },
      { name: 'Subject', type: S, doc: 'Up to 140 characters.' },
      { name: 'StartsAt', type: 'xs:dateTime' },
      { name: 'EndsAt', type: 'xs:dateTime' },
      { name: 'Location', type: S, min: 0 },
      { name: 'MeetingUrl', type: 'xs:anyURI', min: 0, doc: 'https:// link to the online meeting.' },
      { name: 'Description', type: 'xhtml', min: 0, doc: 'Agenda as XHTML (elements in the http://www.w3.org/1999/xhtml namespace).' },
      { name: 'Attendees', type: 'tns:ArrayOfAttendee', min: 0 }
    ],
    ArrayOfAttendee: [{ name: 'Attendee', type: S, min: 0, max: 'unbounded', doc: 'Account name of an invited member.' }],
    ArrayOfEventSummary: [{ name: 'Event', type: 'tns:EventSummary', min: 0, max: 'unbounded' }],
    EventSummary: [
      { name: 'EventId', type: 'xs:int' }, { name: 'Uid', type: S }, { name: 'Subject', type: S }, { name: 'StartsAt', type: 'xs:dateTime' },
      { name: 'EndsAt', type: 'xs:dateTime' }, { name: 'Location', type: S }, { name: 'MeetingUrl', type: 'xs:anyURI' }, { name: 'Organizer', type: S }
    ]
  },
  operations: [
    {
      name: 'PublishEvent',
      doc: 'Creates or updates an event organised by the caller and invites the attendees.',
      input: [{ name: 'Event', type: 'tns:Event' }],
      output: [{ name: 'EventId', type: 'xs:int' }, { name: 'Uid', type: S }],
      sample: `<Event>
  <Uid>nc-cal-8001</Uid>
  <Subject>Driver app palette review</Subject>
  <StartsAt>2026-12-15T10:00:00Z</StartsAt>
  <EndsAt>2026-12-15T10:30:00Z</EndsAt>
  <Location>Lisbon studio</Location>
  <MeetingUrl>https://meet.halcyon-logistics.test/palette</MeetingUrl>
  <Description><p xmlns="http://www.w3.org/1999/xhtml">Final palette, <strong>contrast</strong> check.</p></Description>
  <Attendees>
    <Attendee>priya.shah</Attendee>
  </Attendees>
</Event>`,
      handler({ node, user, binding }) {
        expectOnly(node, ['Event']);
        const ev = child(node, 'Event');
        if (!ev) throw new SoapFault('Client', 'PublishEvent needs an Event element.');
        expectOnly(ev, ['Uid', 'Subject', 'StartsAt', 'EndsAt', 'Location', 'MeetingUrl', 'Description', 'Attendees']);
        const subject = simpleValue(ev, 'Subject').trim();
        if (!subject) throw new SoapFault('Client', 'Subject is required.');
        if (subject.length > 140) throw new SoapFault('Client', 'Subject must be at most 140 characters.');
        const startsAt = dateTime('StartsAt', simpleValue(ev, 'StartsAt'));
        const endsAt = dateTime('EndsAt', simpleValue(ev, 'EndsAt'));
        if (endsAt < startsAt) throw new SoapFault('Client', 'EndsAt must not be before StartsAt.');
        const location = simpleValue(ev, 'Location').trim();
        if (location.length > 120 || /[<>]/.test(location)) throw new SoapFault('Client', 'Location must be plain text of at most 120 characters.');
        const meetingUrl = meetingUrlFor(simpleValue(ev, 'MeetingUrl'), binding);
        const descNode = child(ev, 'Description');
        const descriptionHtml = descNode ? descriptionToHtml(descNode) : '';
        const attendeesNode = child(ev, 'Attendees');
        if (attendeesNode) expectOnly(attendeesNode, ['Attendee']);
        const handles = attendeesNode ? childrenNamed(attendeesNode, 'Attendee').map((a) => simpleValue({ children: [a] }, 'Attendee').trim()) : [];
        if (handles.length > 30) throw new SoapFault('Client', 'At most 30 attendees.');
        const attendees = handles.map((handle) => {
          const row = q.one('SELECT id FROM users WHERE handle = ?', handle);
          if (!row) throw new SoapFault('Client', `Unknown attendee '${handle}'.`);
          return row.id;
        });
        let uid = simpleValue(ev, 'Uid').trim();
        if (uid && !/^[A-Za-z0-9._:-]{1,64}$/.test(uid)) throw new SoapFault('Client', 'Uid may contain letters, digits, dot, underscore, colon and hyphen (up to 64).');
        if (!uid) uid = `nc-sync-${crypto.randomBytes(4).toString('hex')}`;
        const existing = q.one('SELECT id FROM calendar_events WHERE organizer_id = ? AND uid = ?', user.id, uid);
        let id;
        if (existing) {
          id = existing.id;
          q.run(`UPDATE calendar_events SET subject = ?, starts_at = ?, ends_at = ?, location = ?, meeting_url = ?, description_html = ?, binding = ?, created_at = datetime('now') WHERE id = ?`,
            subject, startsAt, endsAt, location, meetingUrl, descriptionHtml, binding.version, id);
          q.run('DELETE FROM event_attendees WHERE event_id = ?', id);
        } else {
          id = Number(q.run('INSERT INTO calendar_events (uid, organizer_id, subject, starts_at, ends_at, location, meeting_url, description_html, binding) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            uid, user.id, subject, startsAt, endsAt, location, meetingUrl, descriptionHtml, binding.version).lastInsertRowid);
        }
        for (const userId of new Set(attendees)) q.run('INSERT INTO event_attendees (event_id, user_id) VALUES (?, ?)', id, userId);
        return `${el('EventId', id)}${el('Uid', uid)}`;
      }
    },
    {
      name: 'ListEvents',
      doc: 'Lists events in a time range (all events when From and To are left out).',
      input: [{ name: 'From', type: 'xs:dateTime', min: 0 }, { name: 'To', type: 'xs:dateTime', min: 0 }],
      output: [{ name: 'Events', type: 'tns:ArrayOfEventSummary' }],
      sample: '<From>2026-12-01T00:00:00Z</From>\n<To>2026-12-31T23:59:59Z</To>',
      handler({ node }) {
        expectOnly(node, ['From', 'To']);
        const from = child(node, 'From') ? dateTime('From', simpleValue(node, 'From')) : '0000';
        const to = child(node, 'To') ? dateTime('To', simpleValue(node, 'To')) : '9999';
        const rows = q.all(`SELECT e.*, u.handle FROM calendar_events e JOIN users u ON u.id = e.organizer_id
                             WHERE e.starts_at >= ? AND e.starts_at <= ? ORDER BY e.starts_at, e.id LIMIT 200`, from, to);
        return `<Events>${rows.map(eventSummaryXml).join('')}</Events>`;
      }
    }
  ]
};
