// REST API v2: meetings. Agendas and minutes are published by DocumentExchange (SOAP); the organiser attaches
// published minutes to the meeting here. Documented in openapi.js.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { apiFail } from '../lib/api-errors.js';
import { canSeeMeeting, meetingsFor } from '../routes/meetings.js';

const router = Router();
const iso = (s) => (s ? `${s.replace(' ', 'T')}Z` : null);
const person = (id) => {
  const u = q.one('SELECT id, handle, full_name FROM users WHERE id = ?', id);
  return u ? { id: u.id, handle: u.handle, name: u.full_name } : null;
};

function meetingJson(m, full = false) {
  const json = { id: m.id, title: m.title, room: m.room, starts_at: iso(m.starts_at), organizer: person(m.organizer_id) };
  if (!full) return json;
  const minutes = m.minutes_id ? q.one('SELECT * FROM meeting_minutes WHERE id = ?', m.minutes_id) : null;
  return {
    ...json,
    attendees: q.all('SELECT user_id FROM meeting_attendees WHERE meeting_id = ? ORDER BY user_id', m.id).map((a) => person(a.user_id)),
    agenda_html: m.agenda_html,
    minutes: minutes ? { id: minutes.id, html: minutes.html, author: person(minutes.author_id), created_at: iso(minutes.created_at) } : null
  };
}

router.get('/api/v2/meetings', requireAuth, (req, res) => {
  res.json({ data: meetingsFor(req.user.id).map((m) => meetingJson(m)) });
});

router.get('/api/v2/meetings/:id', requireAuth, (req, res) => {
  const m = q.one('SELECT * FROM meetings WHERE id = ?', Number(req.params.id));
  if (!m || !canSeeMeeting(m, req.user.id)) return apiFail(req, res, 404, 'not_found', 'No meeting with that id.');
  res.json({ data: meetingJson(m, true) });
});

router.put('/api/v2/meetings/:id/minutes', requireAuth, (req, res) => {
  const m = q.one('SELECT * FROM meetings WHERE id = ?', Number(req.params.id));
  if (!m || !canSeeMeeting(m, req.user.id)) return apiFail(req, res, 404, 'not_found', 'No meeting with that id.');
  if (m.organizer_id !== req.user.id) return apiFail(req, res, 403, 'forbidden', 'Only the organiser attaches minutes to a meeting.');
  if (!req.is('application/json')) return apiFail(req, res, 415, 'unsupported_media_type', 'Send the request body as application/json.');
  const minutesId = Number(req.body?.minutes_id);
  if (!Number.isInteger(minutesId) || minutesId < 1) return apiFail(req, res, 422, 'validation_failed', 'minutes_id must be the MinutesId DocumentExchange returned.');
  const minutes = q.one('SELECT * FROM meeting_minutes WHERE id = ?', minutesId);
  if (!minutes || minutes.author_id !== req.user.id) return apiFail(req, res, 422, 'validation_failed', 'minutes_id must be minutes you published.');
  q.run('UPDATE meetings SET minutes_id = ? WHERE id = ?', minutes.id, m.id);
  res.json({ data: meetingJson(q.one('SELECT * FROM meetings WHERE id = ?', m.id), true) });
});

export default router;
