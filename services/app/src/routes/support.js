import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { notify } from '../lib/notify.js';
import { escalateApiError } from './api-errors-admin.js';

const router = Router();
const CATEGORIES = ['IT & access', 'Hardware', 'Billing', 'Finance', 'Partner API', 'Carrier portal', 'General'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const STATUSES = ['new', 'open', 'pending', 'resolved', 'closed'];
const REFERENCE_PATTERN = /^[A-Z]{2,4}-[0-9]{3,8}$/;

function loadTicket(number) {
  return q.one(
    `SELECT t.*, r.full_name AS requester_name, r.handle AS requester_handle, r.email AS requester_email, r.avatar_color AS requester_color,
            r.department AS requester_department, a.full_name AS assignee_name
       FROM tickets t JOIN users r ON r.id = t.requester_id LEFT JOIN users a ON a.id = t.assignee_id WHERE t.number = ?`, number);
}

router.get('/support', requireAuth, (req, res) => res.redirect('/support/tickets'));

// #region lab:context-html-comment
function ticketSearchDiagnostics(term, status) {
  if (isVulnerable('context-html-comment')) {
    // VULNERABLE: a debugging comment left in the template echoes the raw
    // query. "-->" ends the comment and everything after it is markup.
    return `<!-- ticket-search: q=${term} status=${status || 'any'} -->`;
  }
  // SECURE: never reflect user input into comments; if diagnostics are
  // needed, encode them (encoding ">" means "-->" can never be formed).
  return `<!-- ticket-search: q=${escapeHtml(term)} status=${escapeHtml(status || 'any')} -->`;
}
// #endregion lab:context-html-comment

router.get('/support/tickets', requireAuth, (req, res) => {
  const term = str(req.query.q).trim().slice(0, 200);
  const status = STATUSES.includes(str(req.query.status)) ? str(req.query.status) : '';
  const params = [req.user.id];
  let sql = `SELECT t.*, a.full_name AS assignee_name FROM tickets t LEFT JOIN users a ON a.id = t.assignee_id WHERE t.requester_id = ?`;
  if (status) { sql += ' AND t.status = ?'; params.push(status); }
  if (term) { sql += ' AND (t.subject LIKE ? OR t.number LIKE ? OR t.description LIKE ?)'; params.push(`%${term}%`, `%${term}%`, `%${term}%`); }
  const tickets = q.all(sql + ' ORDER BY t.updated_at DESC', ...params);
  res.render('support/tickets', {
    title: 'Support tickets', nav: 'support', page: 'tickets', tickets, term, status, statuses: STATUSES,
    diagnostics: ticketSearchDiagnostics(term, status), created: str(req.query.created)
  });
});

router.get('/support/tickets/new', requireAuth, (req, res) => {
  res.render('support/new', { title: 'New ticket', nav: 'support', page: 'ticket-form', categories: CATEGORIES, priorities: PRIORITIES, error: '', values: {} });
});

router.post('/support/tickets', requireAuth, (req, res) => {
  const values = {
    subject: str(req.body.subject).trim().slice(0, 160),
    category: CATEGORIES.includes(str(req.body.category)) ? str(req.body.category) : 'General',
    priority: PRIORITIES.includes(str(req.body.priority)) ? str(req.body.priority) : 'normal',
    reference: str(req.body.reference).trim().slice(0, 200),
    description: str(req.body.description).trim().slice(0, 8000)
  };
  let error = '';
  if (!values.subject || !values.description) error = 'Add a subject and describe the problem.';
  // #region lab:stored-ticket-agent-console
  // The form enforces the reference format with a pattern attribute and
  // JavaScript. The secure build repeats the check on the server.
  if (!isVulnerable('stored-ticket-agent-console') && values.reference && !REFERENCE_PATTERN.test(values.reference)) {
    error = 'References look like INV-88213 or IT-20431.';
  }
  // #endregion lab:stored-ticket-agent-console
  if (error) return res.status(400).render('support/new', { title: 'New ticket', nav: 'support', page: 'ticket-form', categories: CATEGORIES, priorities: PRIORITIES, error, values });

  const last = q.one('SELECT number FROM tickets ORDER BY id DESC LIMIT 1');
  const number = `NC-${Number(String(last?.number || 'NC-4800').slice(3)) + 1}`;
  const agent = q.one(`SELECT id FROM users WHERE handle = 'marcus.oyelaran'`);
  q.run(`INSERT INTO tickets (number, requester_id, assignee_id, subject, description, reference, category, priority, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new')`,
    number, req.user.id, agent?.id || null, values.subject, values.description, values.reference, values.category, values.priority);
  if (agent) notify({ userId: agent.id, actorId: req.user.id, kind: 'ticket', title: number, excerpt: `New ticket from ${req.user.full_name}: ${values.subject}`, link: `/support/console/${number}` });
  // A ticket that names an API error reference (API-…) escalates that error to the administrators' API errors page.
  if (values.reference) escalateApiError(values.reference, number, req.user.id);
  res.redirect(`/support/tickets/${number}?created=1`);
});

router.get('/support/tickets/:number', requireAuth, (req, res, next) => {
  const ticket = loadTicket(req.params.number);
  if (!ticket) return next();
  const isStaff = ['agent', 'admin'].includes(req.user.role);
  if (ticket.requester_id !== req.user.id && !isStaff) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'support' });
  const replies = q.all(
    `SELECT r.*, u.full_name, u.avatar_color, u.role FROM ticket_replies r JOIN users u ON u.id = r.author_id
      WHERE r.ticket_id = ? AND r.internal = 0 ORDER BY r.created_at`, ticket.id);
  res.render('support/show', { title: `${ticket.number} · ${ticket.subject}`, nav: 'support', page: 'ticket', ticket, replies, created: req.query.created === '1', isStaff });
});

router.post('/support/tickets/:number/replies', requireAuth, (req, res, next) => {
  const ticket = loadTicket(req.params.number);
  if (!ticket) return next();
  const isStaff = ['agent', 'admin'].includes(req.user.role);
  if (ticket.requester_id !== req.user.id && !isStaff) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'support' });
  const body = str(req.body.body).trim().slice(0, 8000);
  if (body) {
    q.run('INSERT INTO ticket_replies (ticket_id, author_id, body, internal) VALUES (?, ?, ?, 0)', ticket.id, req.user.id, body);
    q.run(`UPDATE tickets SET updated_at = datetime('now'), status = CASE WHEN status IN ('resolved','closed') THEN 'open' ELSE status END WHERE id = ?`, ticket.id);
  }
  res.redirect(`/support/tickets/${ticket.number}`);
});

// ---------- Agent console (support staff) ----------

router.get('/support/console', requireAuth, requireRole('agent', 'admin'), (req, res) => {
  const status = STATUSES.includes(str(req.query.status)) ? str(req.query.status) : '';
  const tickets = q.all(
    `SELECT t.*, r.full_name AS requester_name, r.avatar_color, a.full_name AS assignee_name
       FROM tickets t JOIN users r ON r.id = t.requester_id LEFT JOIN users a ON a.id = t.assignee_id
      ${status ? 'WHERE t.status = ?' : `WHERE t.status NOT IN ('closed')`}
      ORDER BY t.created_at DESC, t.id DESC`, ...(status ? [status] : []));
  const stats = Object.fromEntries(STATUSES.map((s) => [s, q.one('SELECT COUNT(*) AS n FROM tickets WHERE status = ?', s).n]));
  res.render('support/console', { title: 'Agent console', nav: 'console', page: 'console', tickets, status, stats, statuses: STATUSES });
});

router.get('/support/console/:number', requireAuth, requireRole('agent', 'admin'), (req, res, next) => {
  const ticket = loadTicket(req.params.number);
  if (!ticket) return next();
  const replies = q.all(
    `SELECT r.*, u.full_name, u.avatar_color, u.role FROM ticket_replies r JOIN users u ON u.id = r.author_id WHERE r.ticket_id = ? ORDER BY r.created_at`, ticket.id);
  const history = q.all(`SELECT number, subject, status, created_at FROM tickets WHERE requester_id = ? AND id <> ? ORDER BY created_at DESC LIMIT 5`, ticket.requester_id, ticket.id);
  // #region lab:stored-ticket-agent-console
  let referenceHtml = '<span class="muted">—</span>';
  if (ticket.reference) {
    if (isVulnerable('stored-ticket-agent-console')) {
      // VULNERABLE: the console trusts the reference because the customer
      // form "only accepts" values like INV-88213.
      referenceHtml = `<a href="/search?q=${ticket.reference}">${ticket.reference}</a>`;
    } else {
      // SECURE: validated on the server *and* encoded for each output context.
      referenceHtml = `<a href="/search?q=${encodeURIComponent(ticket.reference)}">${escapeHtml(ticket.reference)}</a>`;
    }
  }
  // #endregion lab:stored-ticket-agent-console
  if (ticket.status === 'new') q.run(`UPDATE tickets SET status = 'open' WHERE id = ?`, ticket.id);
  res.render('support/console-ticket', { title: `${ticket.number} · Agent console`, nav: 'console', page: 'console-ticket', ticket, replies, history, referenceHtml, statuses: STATUSES });
});

router.post('/support/console/:number', requireAuth, requireRole('agent', 'admin'), (req, res, next) => {
  const ticket = loadTicket(req.params.number);
  if (!ticket) return next();
  const body = str(req.body.body).trim().slice(0, 8000);
  const status = STATUSES.includes(str(req.body.status)) ? str(req.body.status) : ticket.status;
  if (body) q.run('INSERT INTO ticket_replies (ticket_id, author_id, body, internal) VALUES (?, ?, ?, ?)', ticket.id, req.user.id, body, req.body.internal === 'on' ? 1 : 0);
  q.run(`UPDATE tickets SET status = ?, updated_at = datetime('now') WHERE id = ?`, status, ticket.id);
  res.redirect(`/support/console/${ticket.number}`);
});

// ---------- Help center ----------

router.get('/support/help', requireAuth, (req, res) => {
  const categories = q.all('SELECT category, COUNT(*) AS n FROM help_articles GROUP BY category ORDER BY category');
  const popular = q.all('SELECT slug, title, summary, category FROM help_articles ORDER BY updated_at DESC LIMIT 6');
  res.render('support/help', { title: 'Help center', nav: 'support', page: 'help', categories, popular });
});

router.get('/api/help/search', requireAuth, (req, res) => {
  const term = str(req.query.q).trim().slice(0, 200);
  if (!term) return res.json([]);
  const like = `%${term}%`;
  res.json(q.all('SELECT slug, title, summary, category FROM help_articles WHERE title LIKE ? OR summary LIKE ? OR category LIKE ? ORDER BY title LIMIT 10', like, like, like));
});

router.get('/support/help/:slug', requireAuth, (req, res, next) => {
  const article = q.one('SELECT * FROM help_articles WHERE slug = ?', req.params.slug);
  if (!article) return next();
  const related = q.all('SELECT slug, title FROM help_articles WHERE category = ? AND id <> ? LIMIT 4', article.category, article.id);
  res.render('support/article', { title: article.title, nav: 'support', page: 'help-article', article, related });
});

export default router;
