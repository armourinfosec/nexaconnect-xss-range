// Meetings: the meetings a member organises or attends, with the agendas and minutes DocumentExchange (SOAP)
// publishes. The list shows agenda previews; a meeting page draws its minutes from GET /api/v2/meetings/:id.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript } from '../lib/html.js';
import { sanitizeRichText } from '../lib/sanitizers.js';

const router = Router();

export function meetingsFor(userId) {
  return q.all(`SELECT m.*, u.full_name AS organizer_name FROM meetings m JOIN users u ON u.id = m.organizer_id
                 WHERE m.organizer_id = ? OR EXISTS (SELECT 1 FROM meeting_attendees a WHERE a.meeting_id = m.id AND a.user_id = ?)
                 ORDER BY m.starts_at, m.id`, userId, userId);
}

export function canSeeMeeting(meeting, userId) {
  return meeting.organizer_id === userId || Boolean(q.one('SELECT 1 FROM meeting_attendees WHERE meeting_id = ? AND user_id = ?', meeting.id, userId));
}

router.get('/meetings', requireAuth, (req, res) => {
  const meetings = meetingsFor(req.user.id);
  const agendas = Object.fromEntries(meetings.map((m) => [m.id, m.agenda_html]));
  res.render('meetings/index', { title: 'Meetings', nav: 'meetings', page: 'meetings', meetings, agendasJson: jsonForScript(agendas) });
});

router.get('/meetings/:id', requireAuth, (req, res, next) => {
  const meeting = q.one('SELECT m.*, u.full_name AS organizer_name FROM meetings m JOIN users u ON u.id = m.organizer_id WHERE m.id = ?', Number(req.params.id));
  if (!meeting || !canSeeMeeting(meeting, req.user.id)) return next();
  const attendees = q.all('SELECT u.full_name, u.handle FROM meeting_attendees a JOIN users u ON u.id = a.user_id WHERE a.meeting_id = ? ORDER BY u.full_name', meeting.id);
  res.render('meetings/show', { title: meeting.title, nav: 'meetings', page: 'meeting', meeting: { ...meeting, agendaHtml: sanitizeRichText(meeting.agenda_html) }, attendees, isOrganizer: meeting.organizer_id === req.user.id });
});

export default router;
