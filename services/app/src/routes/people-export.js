// Administration › People export: an HTML export of every member's skills and endorsements (set through the GraphQL
// API), built on request and kept.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

// #region lab:graphql-nested-skills-export
function exportHtml(members) {
  // VULNERABLE: skills are moderated by the API, so their strings are written into the export as stored.
  // SECURE: every value is HTML-encoded.
  const out = isVulnerable('graphql-nested-skills-export') ? (v) => String(v ?? '') : escapeHtml;
  return members.map((m) => `<section class="export-member"><h3>${escapeHtml(m.full_name)} <small>${escapeHtml(m.department || '')}</small></h3><ul>${
    m.skills.map((s) => `<li><strong>${out(s.name)}</strong> · level ${Number(s.level) || 1}${
      s.endorsements?.length ? `<ul>${s.endorsements.map((e) => `<li>${out(e.from)}: ${out(e.note)}</li>`).join('')}</ul>` : ''}</li>`).join('')
  }</ul></section>`).join('\n');
}
// #endregion lab:graphql-nested-skills-export

router.get('/admin/people-export', ...adminOnly, (req, res) => {
  const exports = q.all('SELECT e.id, e.created_at, u.full_name AS built_by_name FROM people_exports e JOIN users u ON u.id = e.built_by ORDER BY e.id DESC LIMIT 20');
  res.render('admin/people-exports', { title: 'People export', nav: 'admin', page: 'admin-people-export', tab: 'people-export', exports });
});

router.post('/admin/people-export', ...adminOnly, (req, res) => {
  const members = q.all('SELECT u.full_name, u.department, s.skills_json FROM member_skills s JOIN users u ON u.id = s.user_id ORDER BY u.full_name')
    .map((m) => ({ ...m, skills: JSON.parse(m.skills_json) }));
  const id = q.run('INSERT INTO people_exports (built_by, html) VALUES (?, ?)', req.user.id, exportHtml(members)).lastInsertRowid;
  res.redirect(`/admin/people-export/${id}`);
});

router.get('/admin/people-export/:id', ...adminOnly, (req, res, next) => {
  const e = q.one('SELECT e.*, u.full_name AS built_by_name FROM people_exports e JOIN users u ON u.id = e.built_by WHERE e.id = ?', Number(req.params.id));
  if (!e) return next();
  res.render('admin/people-export', { title: `People export ${e.id}`, nav: 'admin', page: 'admin-people-export', tab: 'people-export', e });
});

export default router;
