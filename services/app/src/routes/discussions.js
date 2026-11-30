import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, str, truncate } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { htmlToText } from '../lib/sanitizers.js';
import { recordActivity } from '../lib/activity.js';
import { fmt } from '../lib/format.js';

const router = Router();
const CATEGORIES = ['General', 'Engineering', 'Product', 'Design', 'Support'];

router.get('/discussions', requireAuth, (req, res) => {
  const category = CATEGORIES.includes(str(req.query.category)) ? str(req.query.category) : '';
  const threads = q.all(
    `SELECT th.*, u.full_name AS author_name, u.avatar_color,
            (SELECT COUNT(*) - 1 FROM posts WHERE thread_id = th.id) AS replies,
            (SELECT body_html FROM posts WHERE thread_id = th.id ORDER BY created_at ASC LIMIT 1) AS first_post
       FROM threads th JOIN users u ON u.id = th.author_id
      ${category ? 'WHERE th.category = ?' : ''}
      ORDER BY th.pinned DESC, th.last_activity_at DESC`, ...(category ? [category] : []));
  for (const t of threads) t.excerpt = truncate(htmlToText(t.first_post), 150);
  res.render('discussions/index', { title: 'Discussions', nav: 'discussions', page: 'discussions', threads, category, categories: CATEGORIES });
});

router.get('/discussions/new', requireAuth, (req, res) => {
  res.render('discussions/new', { title: 'New discussion', nav: 'discussions', page: 'discussion-form', categories: CATEGORIES, error: '' });
});

router.post('/discussions', requireAuth, (req, res) => {
  const title = str(req.body.title).trim().slice(0, 160);
  const category = CATEGORIES.includes(str(req.body.category)) ? str(req.body.category) : 'General';
  const body = str(req.body.body_html).slice(0, 20000);
  if (!title || !htmlToText(body)) {
    return res.status(400).render('discussions/new', { title: 'New discussion', nav: 'discussions', page: 'discussion-form', categories: CATEGORIES, error: 'Add a title and a message.' });
  }
  const info = q.run('INSERT INTO threads (category, title, author_id) VALUES (?, ?, ?)', category, title, req.user.id);
  q.run('INSERT INTO posts (thread_id, author_id, body_html) VALUES (?, ?, ?)', info.lastInsertRowid, req.user.id, body);
  recordActivity(req.user.id, 'started', 'thread', String(info.lastInsertRowid), `started a discussion: <a href="/discussions/${info.lastInsertRowid}">${escapeHtml(title)}</a>`);
  res.redirect(`/discussions/${info.lastInsertRowid}`);
});

// #region lab:filter-double-decode
function highlightBannerHtml(raw) {
  if (isVulnerable('filter-double-decode')) {
    // Input validation: strip characters that could form markup...
    let term = raw.replace(/[<>"']/g, '');
    // ...then decode again, because links in the e-mail digest are
    // double-encoded. The second decode runs *after* the validation.
    try { term = decodeURIComponent(term); } catch { /* keep as is */ }
    return `Showing replies that mention “<mark>${term}</mark>”`;
  }
  // SECURE: decode exactly once (Express already did) and encode on output.
  return `Showing replies that mention “<mark>${escapeHtml(raw)}</mark>”`;
}
// #endregion lab:filter-double-decode

router.get('/discussions/:id', requireAuth, (req, res, next) => {
  const thread = q.one(
    `SELECT th.*, u.full_name AS author_name, u.handle AS author_handle FROM threads th JOIN users u ON u.id = th.author_id WHERE th.id = ?`,
    Number(req.params.id));
  if (!thread) return next();
  const highlight = str(req.query.highlight).slice(0, 200);
  const participants = q.all(
    `SELECT DISTINCT u.full_name, u.avatar_color, u.handle FROM posts p JOIN users u ON u.id = p.author_id WHERE p.thread_id = ?`, thread.id);
  const replyCount = q.one('SELECT COUNT(*) - 1 AS n FROM posts WHERE thread_id = ?', thread.id).n;
  res.render('discussions/show', {
    title: thread.title, nav: 'discussions', page: 'discussion', thread, participants, replyCount,
    highlight, highlightHtml: highlight ? highlightBannerHtml(highlight) : ''
  });
});

router.post('/discussions/:id/replies', requireAuth, (req, res, next) => {
  const thread = q.one('SELECT * FROM threads WHERE id = ?', Number(req.params.id));
  if (!thread) return next();
  const body = str(req.body.body_html).slice(0, 20000);
  if (htmlToText(body) || /<img/i.test(body)) {
    q.run('INSERT INTO posts (thread_id, author_id, body_html) VALUES (?, ?, ?)', thread.id, req.user.id, body);
    q.run(`UPDATE threads SET last_activity_at = datetime('now') WHERE id = ?`, thread.id);
    recordActivity(req.user.id, 'replied', 'thread', String(thread.id), `replied to <a href="/discussions/${thread.id}">${escapeHtml(thread.title)}</a>`);
  }
  res.redirect(`/discussions/${thread.id}#latest`);
});

// Posts are delivered as stored editor HTML; the thread view sanitises them
// in the browser before rendering.
router.get('/api/discussions/:id/posts', requireAuth, (req, res) => {
  const rows = q.all(
    `SELECT p.id, p.body_html, p.created_at, u.full_name, u.handle, u.job_title, u.avatar_color
       FROM posts p JOIN users u ON u.id = p.author_id WHERE p.thread_id = ? ORDER BY p.created_at ASC, p.id ASC`, Number(req.params.id));
  res.json(rows.map((r) => ({
    id: r.id, html: r.body_html, when: fmt.relative(r.created_at),
    author: { name: r.full_name, handle: r.handle, title: r.job_title, color: r.avatar_color, initials: fmt.initials(r.full_name) }
  })));
});

export default router;
