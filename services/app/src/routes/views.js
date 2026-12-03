// Task views: saved task tables (columns, status filter) that a member can share. The page draws the table from the
// web client's API (GET /api/v2/internal/views/:id); sharing is done here, on the page.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { notify } from '../lib/notify.js';
import { VIEW_FIELDS, canSeeView } from '../api/rest-workspace.js';

const router = Router();

router.get('/views', requireAuth, (req, res) => {
  const views = q.all(`SELECT v.*, (SELECT COUNT(*) FROM task_view_shares s WHERE s.view_id = v.id) AS shares FROM task_views v WHERE v.owner_id = ? ORDER BY v.id DESC`, req.user.id);
  const shared = q.all(`SELECT v.*, u.full_name AS owner_name FROM task_views v JOIN task_view_shares s ON s.view_id = v.id JOIN users u ON u.id = v.owner_id WHERE s.user_id = ? ORDER BY s.shared_at DESC, s.rowid DESC`, req.user.id);
  res.render('views/index', { title: 'Task views', nav: 'views', page: 'views', views, shared, fields: VIEW_FIELDS });
});

router.get('/views/:id', requireAuth, (req, res, next) => {
  const view = q.one('SELECT v.*, u.full_name AS owner_name FROM task_views v JOIN users u ON u.id = v.owner_id WHERE v.id = ?', Number(req.params.id));
  if (!view || !canSeeView(view, req.user.id)) return next();
  const shares = q.all('SELECT u.full_name, u.handle FROM task_view_shares s JOIN users u ON u.id = s.user_id WHERE s.view_id = ? ORDER BY s.shared_at, s.rowid', view.id);
  res.render('views/show', { title: view.name, nav: 'views', page: 'view', view, shares, isOwner: view.owner_id === req.user.id, shared: req.query.shared === '1', shareError: req.query.error === '1' });
});

router.post('/views/:id/share', requireAuth, (req, res, next) => {
  const view = q.one('SELECT * FROM task_views WHERE id = ?', Number(req.params.id));
  if (!view) return next();
  if (view.owner_id !== req.user.id) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  const target = q.one('SELECT id FROM users WHERE handle = ?', String(req.body.handle || '').trim().replace(/^@/, '').toLowerCase());
  if (!target || target.id === req.user.id) return res.redirect(`/views/${view.id}?error=1`);
  if (!q.one('SELECT 1 FROM task_view_shares WHERE view_id = ? AND user_id = ?', view.id, target.id)) {
    q.run('INSERT INTO task_view_shares (view_id, user_id) VALUES (?, ?)', view.id, target.id);
    notify({ userId: target.id, actorId: req.user.id, kind: 'view', title: `${req.user.full_name} shared the task view "${view.name}" with you`, excerpt: '', link: `/views/${view.id}` });
  }
  res.redirect(`/views/${view.id}?shared=1`);
});

export default router;
