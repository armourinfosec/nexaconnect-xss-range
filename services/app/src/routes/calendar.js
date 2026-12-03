// Calendar: events published by the desktop calendar connectors and the meeting-room panels (CalendarSync, SOAP).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, safeUrl } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { fmt } from '../lib/format.js';

const router = Router();

// #region lab:soap-event-subject
function subjectHtml(subject) {
  if (isVulnerable('soap-event-subject')) {
    // VULNERABLE: events come from the calendar connectors, "not from people", so the subject is printed as
    // it was synced.
    return String(subject);
  }
  // SECURE: synced data is input like any other: encode the subject for HTML.
  return escapeHtml(subject);
}
// #endregion lab:soap-event-subject

// #region lab:soap12-meeting-link
function meetingHref(url) {
  if (isVulnerable('soap12-meeting-link')) {
    // VULNERABLE: the link was "checked by the sync service", so the page only encodes it for the attribute.
    // Encoding keeps the value inside href="…"; it does not change what a javascript: URL does when clicked.
    return String(url || '');
  }
  // SECURE: check the scheme again where the link is written: only https links become Join links.
  return safeUrl(url, { allowRelative: false, schemes: ['https:'] }) || '';
}
// #endregion lab:soap12-meeting-link

// #region lab:soap-namespace-confusion
function descriptionHtml(stored) {
  if (isVulnerable('soap-namespace-confusion')) {
    // VULNERABLE: the description was filtered by the sync service when it arrived, so it is printed as stored.
    return String(stored || '');
  }
  // SECURE: sanitise rich text at output too, with the documented policy.
  return sanitizeRichText(stored);
}
// #endregion lab:soap-namespace-confusion

function when(e) {
  const start = fmt.dateTime(e.starts_at);
  const end = new Date(e.ends_at);
  return `${start.replace(/ UTC$/, '')}–${String(end.getUTCHours()).padStart(2, '0')}:${String(end.getUTCMinutes()).padStart(2, '0')} UTC`;
}

const view = (e) => ({ ...e, subjectHtml: subjectHtml(e.subject), href: meetingHref(e.meeting_url), descriptionHtml: descriptionHtml(e.description_html), when: when(e) });

router.get('/calendar', requireAuth, (req, res) => {
  const select = `SELECT e.*, u.full_name AS organizer_name, (SELECT COUNT(*) FROM event_attendees a WHERE a.event_id = e.id) AS attendee_count
                    FROM calendar_events e JOIN users u ON u.id = e.organizer_id`;
  const events = q.all(`${select} ORDER BY e.starts_at, e.id`).map(view);
  const invitations = q.all(`${select} JOIN event_attendees a ON a.event_id = e.id AND a.user_id = ? ORDER BY e.created_at DESC, e.id DESC LIMIT 5`, req.user.id).map(view);
  res.render('calendar', { title: 'Calendar', nav: 'calendar', page: 'calendar', events, invitations });
});

export default router;
