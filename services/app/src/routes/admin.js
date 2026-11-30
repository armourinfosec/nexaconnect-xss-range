import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

router.get('/admin', ...adminOnly, (req, res) => {
  const stats = {
    members: q.one('SELECT COUNT(*) AS n FROM users').n,
    admins: q.one(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin'`).n,
    sessions: q.one(`SELECT COUNT(*) AS n FROM sessions WHERE expires_at > datetime('now')`).n,
    openTickets: q.one(`SELECT COUNT(*) AS n FROM tickets WHERE status NOT IN ('resolved','closed')`).n,
    storage: q.one('SELECT COALESCE(SUM(size_bytes), 0) AS n FROM files').n,
    projects: q.one('SELECT COUNT(*) AS n FROM projects').n
  };
  const audit = q.all(`SELECT a.*, u.full_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC, a.id DESC LIMIT 8`);
  const roles = q.all('SELECT role, COUNT(*) AS n FROM users GROUP BY role');
  res.render('admin/index', { title: 'Administration', nav: 'admin', page: 'admin', stats, audit, roles });
});

router.get('/admin/users', ...adminOnly, (req, res) => {
  const users = q.all('SELECT handle, email, full_name, job_title, department, role, avatar_color, last_seen_at, created_at FROM users ORDER BY full_name');
  res.render('admin/users', { title: 'Members', nav: 'admin', page: 'admin-users', users });
});

router.get('/admin/audit', ...adminOnly, (req, res) => {
  const audit = q.all(`SELECT a.*, u.full_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC, a.id DESC LIMIT 100`);
  res.render('admin/audit', { title: 'Audit log', nav: 'admin', page: 'admin-audit', audit });
});

router.get('/admin/reports', ...adminOnly, (req, res) => {
  const reports = q.all(`SELECT r.id, r.kind, r.title, r.row_count, r.created_at, u.full_name AS generated_by_name FROM generated_reports r JOIN users u ON u.id = r.generated_by ORDER BY r.created_at DESC, r.id DESC`);
  res.render('admin/reports', { title: 'Admin reports', nav: 'admin-reports', page: 'admin-reports', reports });
});

// #region lab:second-order-admin-report
// Access-review reports are generated once and stored as HTML so auditors
// see exactly what the administrator saw at the time.
function buildAccessReviewHtml(users) {
  const vulnerable = isVulnerable('second-order-admin-report');
  // VULNERABLE: profile fields were safely encoded everywhere *else* in the
  // app, so the report generator inserts them as-is ("it's our own data").
  // SECURE: encode every value at the point it is written into HTML.
  const cell = (value) => (vulnerable ? String(value ?? '') : escapeHtml(value ?? ''));
  const rows = users.map((u) => `<tr><td>${cell(u.full_name)}<div class="small muted">${cell(u.email)}</div></td><td>${cell(u.job_title)}</td><td>${cell(u.department)}</td><td>${cell(u.role)}</td><td>${cell(u.last_seen_at ? fmt.relative(u.last_seen_at) : 'never')}</td></tr>`).join('');
  return `<table class="table"><thead><tr><th>Member</th><th>Job title</th><th>Department</th><th>Role</th><th>Last seen</th></tr></thead><tbody>${rows}</tbody></table>`;
}
// #endregion lab:second-order-admin-report

router.post('/admin/reports', ...adminOnly, (req, res) => {
  const kind = str(req.body.kind) === 'inactive-members' ? 'inactive-members' : 'access-review';
  const users = kind === 'inactive-members'
    ? q.all(`SELECT * FROM users WHERE last_seen_at IS NULL OR last_seen_at < datetime('now', '-1 days') ORDER BY last_seen_at`)
    : q.all('SELECT * FROM users ORDER BY role, full_name');
  const title = kind === 'inactive-members' ? `Inactive members — ${fmt.date(new Date().toISOString())}` : `Workspace access review — ${fmt.date(new Date().toISOString())}`;
  const info = q.run('INSERT INTO generated_reports (kind, title, generated_by, html, row_count) VALUES (?, ?, ?, ?, ?)', kind, title, req.user.id, buildAccessReviewHtml(users), users.length);
  q.run(`INSERT INTO audit_log (actor_id, action, detail) VALUES (?, 'report.generated', ?)`, req.user.id, title);
  res.redirect(`/admin/reports/${info.lastInsertRowid}`);
});

router.get('/admin/reports/:id', ...adminOnly, (req, res, next) => {
  const report = q.one(`SELECT r.*, u.full_name AS generated_by_name FROM generated_reports r JOIN users u ON u.id = r.generated_by WHERE r.id = ?`, Number(req.params.id));
  if (!report) return next();
  res.render('admin/report', { title: report.title, nav: 'admin-reports', page: 'admin-report', report });
});

export default router;
