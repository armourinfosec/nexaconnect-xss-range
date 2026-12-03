// Support › Partner tickets: tickets the carrier partners raise from their own helpdesks through HelpdeskSync (SOAP),
// with the partners' replies. A member can ask a colleague to look at a partner ticket.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, jsonForScript } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { notify } from '../lib/notify.js';
import { partnerTicketNumber } from '../soap/helpdesk.js';

const router = Router();

// #region lab:soap-helpdesk-utf16
function partnerSubjectHtml(subject) {
  if (isVulnerable('soap-helpdesk-utf16')) {
    // VULNERABLE: partner helpdesks send subjects with their own formatting (<b>, <i>); every HelpdeskSync request
    // passes the edge rules, so the subject is shown as sent.
    return subject;
  }
  // SECURE: the subject is text, HTML-encoded at output whatever the edge let through.
  return escapeHtml(subject);
}
// #endregion lab:soap-helpdesk-utf16

router.get('/support/partner-tickets', requireAuth, (req, res) => {
  const tickets = q.all(`SELECT t.*, (SELECT COUNT(*) FROM partner_replies r WHERE r.ticket_id = t.id) AS replies
                           FROM partner_tickets t ORDER BY t.created_at DESC, t.id DESC LIMIT 100`)
    .map((t) => ({ ...t, number: partnerTicketNumber(t.id), subjectHtml: partnerSubjectHtml(t.subject) }));
  res.render('support/partner-tickets', { title: 'Partner tickets', nav: 'partner-tickets', page: 'partner-tickets', tickets });
});

router.get('/support/partner-tickets/:id', requireAuth, (req, res, next) => {
  const ticket = q.one('SELECT * FROM partner_tickets WHERE id = ?', Number(req.params.id));
  if (!ticket) return next();
  const number = partnerTicketNumber(ticket.id);
  const replies = q.all('SELECT * FROM partner_replies WHERE ticket_id = ? ORDER BY created_at, id', ticket.id);
  const asked = q.all('SELECT u.full_name, u.handle FROM partner_ticket_shares s JOIN users u ON u.id = s.user_id WHERE s.ticket_id = ? ORDER BY s.shared_at, s.rowid', ticket.id);
  // The placeholders a partner agent's signature may use ({{ ticket.number }} and so on), filled in by the page.
  const scope = { ticket: { number, subject: ticket.subject, partner: ticket.partner } };
  res.render('support/partner-ticket', {
    title: number, nav: 'partner-tickets', page: 'partner-ticket', ticket: { ...ticket, number }, replies, asked,
    scopeJson: jsonForScript(scope), shared: req.query.shared === '1', shareError: req.query.error === '1'
  });
});

router.post('/support/partner-tickets/:id/share', requireAuth, (req, res, next) => {
  const ticket = q.one('SELECT * FROM partner_tickets WHERE id = ?', Number(req.params.id));
  if (!ticket) return next();
  const target = q.one('SELECT id FROM users WHERE handle = ?', String(req.body.handle || '').trim().replace(/^@/, '').toLowerCase());
  if (!target || target.id === req.user.id) return res.redirect(`/support/partner-tickets/${ticket.id}?error=1`);
  if (!q.one('SELECT 1 FROM partner_ticket_shares WHERE ticket_id = ? AND user_id = ?', ticket.id, target.id)) {
    q.run('INSERT INTO partner_ticket_shares (ticket_id, user_id, shared_by) VALUES (?, ?, ?)', ticket.id, target.id, req.user.id);
    notify({ userId: target.id, actorId: req.user.id, kind: 'ticket', title: `${req.user.full_name} asked you to look at partner ticket ${partnerTicketNumber(ticket.id)}`, excerpt: `${ticket.partner}: ${ticket.subject}`.slice(0, 160), link: `/support/partner-tickets/${ticket.id}` });
  }
  res.redirect(`/support/partner-tickets/${ticket.id}?shared=1`);
});

export default router;
