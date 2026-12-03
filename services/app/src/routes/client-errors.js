// Client error reports: GraphQL errors the web client could not handle, reported with reportClientError. A member
// escalates a report under Account › Reported errors; administrators look at escalated reports.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { jsonForScript } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { notify } from '../lib/notify.js';
import { traceRef } from '../graphql/workspace.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];
const REPORT = `SELECT r.*, t.field, t.message, u.full_name AS reporter FROM client_error_reports r JOIN graphql_traces t ON t.id = r.trace_id JOIN users u ON u.id = r.user_id`;

router.get('/account/reported-errors', requireAuth, (req, res) => {
  const reports = q.all(`${REPORT} WHERE r.user_id = ? ORDER BY r.id DESC`, req.user.id).map((r) => ({ ...r, ref: traceRef(r.trace_id) }));
  res.render('account/reported-errors', { title: 'Reported errors', nav: '', page: 'reported-errors', reports, escalated: req.query.escalated === '1' });
});

router.post('/account/reported-errors/:id/escalate', requireAuth, (req, res, next) => {
  const r = q.one('SELECT * FROM client_error_reports WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!r) return next();
  if (!r.escalated_at) {
    q.run(`UPDATE client_error_reports SET escalated_at = datetime('now') WHERE id = ?`, r.id);
    for (const admin of q.all(`SELECT id FROM users WHERE role = 'admin'`)) {
      notify({ userId: admin.id, actorId: req.user.id, kind: 'error', title: `${req.user.full_name} escalated a client error (${traceRef(r.trace_id)})`, excerpt: '', link: `/admin/client-errors/${r.id}` });
    }
  }
  res.redirect('/account/reported-errors?escalated=1');
});

router.get('/admin/client-errors', ...adminOnly, (req, res) => {
  const reports = q.all(`${REPORT} WHERE r.escalated_at IS NOT NULL ORDER BY r.escalated_at DESC, r.id DESC`).map((r) => ({ ...r, ref: traceRef(r.trace_id) }));
  res.render('admin/client-errors', { title: 'Client errors', nav: 'admin', page: 'admin-client-errors', tab: 'client-errors', reports });
});

// #region lab:graphql-ins-client-error-console
// The error page hands its headline to the console script in an inline script.
function headlineForScript(field, message) {
  if (isVulnerable('graphql-ins-client-error-console')) {
    // VULNERABLE: the headline is written into a template literal; backticks and "</" are escaped, so nothing ends
    // the literal or the script. A template literal also evaluates ${…}.
    const esc = (s) => String(s).replace(/`/g, '\\`').replace(/<\//g, '<\\/');
    return `\`${esc(field)} failed: ${esc(message)}\``;
  }
  // SECURE: the headline is a JSON string literal, safe inside a script element; nothing in it is evaluated.
  return jsonForScript(`${field} failed: ${message}`);
}
// #endregion lab:graphql-ins-client-error-console

router.get('/admin/client-errors/:id', ...adminOnly, (req, res, next) => {
  const r = q.one(`${REPORT} WHERE r.id = ? AND r.escalated_at IS NOT NULL`, Number(req.params.id));
  if (!r) return next();
  res.render('admin/client-error', {
    title: `Client error ${traceRef(r.trace_id)}`, nav: 'admin', page: 'admin-client-error', tab: 'client-errors',
    r: { ...r, ref: traceRef(r.trace_id) }, headlineJs: headlineForScript(r.field, r.message)
  });
});

export default router;
