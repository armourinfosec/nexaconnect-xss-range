import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';

const router = Router();

router.get('/search', requireAuth, (req, res) => {
  const term = str(req.query.q).trim().slice(0, 200);
  const like = `%${term}%`;
  const isAgent = ['agent', 'admin'].includes(req.user.role);
  const results = term ? {
    projects: q.all(`SELECT code, name, status, description_html FROM projects WHERE name LIKE ? OR code LIKE ? OR description_html LIKE ? LIMIT 8`, like, like, like),
    people: q.all(`SELECT handle, full_name, job_title, avatar_color FROM users WHERE full_name LIKE ? OR handle LIKE ? OR job_title LIKE ? OR department LIKE ? LIMIT 8`, like, like, like, like),
    threads: q.all(`SELECT id, title, category FROM threads WHERE title LIKE ? LIMIT 8`, like),
    files: q.all(`SELECT public_id, name, folder FROM files WHERE name LIKE ? LIMIT 8`, like),
    tickets: q.all(`SELECT number, subject, status FROM tickets WHERE (subject LIKE ? OR number LIKE ?) AND (requester_id = ? OR ?) LIMIT 8`, like, like, req.user.id, isAgent ? 1 : 0),
    help: q.all(`SELECT slug, title, summary FROM help_articles WHERE title LIKE ? OR summary LIKE ? LIMIT 5`, like, like)
  } : null;
  const total = results ? Object.values(results).reduce((n, list) => n + list.length, 0) : 0;

  // #region lab:reflected-search
  let headingHtml = '';
  if (term) {
    if (isVulnerable('reflected-search')) {
      // VULNERABLE: the search term is placed into the HTML response as-is.
      headingHtml = `${total} result${total === 1 ? '' : 's'} for “${term}”`;
    } else {
      // SECURE: HTML-encode the term for an element-content context.
      headingHtml = `${total} result${total === 1 ? '' : 's'} for “${escapeHtml(term)}”`;
    }
  }
  // #endregion lab:reflected-search

  res.render('search', { title: term ? `Search: ${term}` : 'Search', nav: '', page: 'search', term, results, total, headingHtml, searchValue: term });
});

export default router;
