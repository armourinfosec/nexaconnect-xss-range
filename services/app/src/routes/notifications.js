import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { fmt } from '../lib/format.js';

const router = Router();

router.get('/notifications', requireAuth, (req, res) => {
  res.render('notifications', { title: 'Notifications', nav: '', page: 'notifications' });
});

router.get('/api/notifications', requireAuth, (req, res) => {
  const filter = req.query.filter === 'unread' ? 'AND n.read_at IS NULL' : '';
  const rows = q.all(
    `SELECT n.*, u.full_name AS actor_name, u.handle AS actor_handle, u.avatar_color AS actor_color
       FROM notifications n LEFT JOIN users u ON u.id = n.actor_id
      WHERE n.user_id = ? ${filter} ORDER BY n.created_at DESC, n.id DESC LIMIT 50`, req.user.id);
  res.json(rows.map((n) => ({
    id: n.id, kind: n.kind, title: n.title, excerpt: n.excerpt, link: n.link.startsWith('/') ? n.link : '/',
    unread: !n.read_at, when: fmt.relative(n.created_at),
    actor: n.actor_name ? { name: n.actor_name, handle: n.actor_handle, color: n.actor_color, initials: fmt.initials(n.actor_name) } : null
  })));
});

router.post('/api/notifications/read-all', requireAuth, (req, res) => {
  q.run(`UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`, req.user.id);
  res.json({ ok: true });
});

router.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  q.run(`UPDATE notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?`, Number(req.params.id), req.user.id);
  res.json({ ok: true });
});

export default router;
