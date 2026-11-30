import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Router } from 'express';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';
import { config } from '../config.js';

const router = Router();

// The page component is compiled from src/shared by scripts/build-client.mjs.
const componentPath = path.join(config.distDir, 'server', 'integration-page.js');
const { IntegrationPage } = fs.existsSync(componentPath)
  ? await import(pathToFileURL(componentPath).href)
  : { IntegrationPage: () => createElement('p', null, 'Integration view unavailable: run the client build.') };

router.get('/integrations', requireAuth, (req, res) => {
  const category = str(req.query.category);
  const integrations = q.all(
    `SELECT i.*, (SELECT AVG(rating) FROM reviews WHERE integration_id = i.id) AS avg_rating,
            (SELECT COUNT(*) FROM reviews WHERE integration_id = i.id) AS review_count
       FROM integrations i ${category ? 'WHERE i.category = ?' : ''} ORDER BY i.installs DESC`, ...(category ? [category] : []));
  const categories = q.all('SELECT DISTINCT category FROM integrations ORDER BY category').map((r) => r.category);
  res.render('integrations/index', { title: 'Integrations', nav: 'integrations', page: 'integrations', integrations, categories, category });
});

// #region lab:framework-ssr-state
// The server renders the React component to HTML and hands the same data to
// the browser so React can hydrate. React escapes everything it renders;
// the state handed over in the <script> element is outside React's control.
function serializeState(state) {
  if (isVulnerable('framework-ssr-state')) {
    // VULNERABLE: JSON.stringify does not escape "</script>" or "<!--".
    return `window.__NEXA_STATE__ = ${JSON.stringify(state)};`;
  }
  // SECURE: escape <, >, & and line separators so the HTML parser can never
  // end the script element early.
  return `window.__NEXA_STATE__ = ${jsonForScript(state)};`;
}
// #endregion lab:framework-ssr-state

router.get('/integrations/:slug', requireAuth, (req, res, next) => {
  const integration = q.one('SELECT * FROM integrations WHERE slug = ?', req.params.slug);
  if (!integration) return next();
  const reviews = q.all(
    `SELECT r.id, r.rating, r.headline, r.body, r.created_at, u.full_name, u.job_title FROM reviews r JOIN users u ON u.id = r.author_id
      WHERE r.integration_id = ? ORDER BY r.created_at DESC, r.id DESC`, integration.id);
  const average = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const state = {
    integration: {
      slug: integration.slug, name: integration.name, vendor: integration.vendor, category: integration.category,
      tagline: integration.tagline, description: integration.description, installs: integration.installs,
      color: integration.color, installed: integration.installed, initials: fmt.initials(integration.name),
      website: `https://${integration.slug}.example`
    },
    reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, headline: r.headline, body: r.body, author: r.full_name, title: r.job_title, date: fmt.date(r.created_at) })),
    average,
    canReview: true,
    csrfToken: req.csrfToken
  };
  const ssrHtml = renderToString(createElement(IntegrationPage, { data: state }));
  res.render('integrations/show', { title: integration.name, nav: 'integrations', page: 'integration', integration, ssrHtml, stateScript: serializeState(state) });
});

router.post('/api/integrations/:slug/reviews', requireAuth, (req, res) => {
  const integration = q.one('SELECT id FROM integrations WHERE slug = ?', req.params.slug);
  if (!integration) return res.status(404).json({ error: 'Not found' });
  const rating = Math.round(Number(req.body?.rating));
  const headline = str(req.body?.headline).trim().slice(0, 120);
  const body = str(req.body?.body).trim().slice(0, 2000);
  if (!(rating >= 1 && rating <= 5) || !headline || !body) return res.status(400).json({ error: 'Rating, headline and review are required.' });
  q.run('INSERT INTO reviews (integration_id, author_id, rating, headline, body) VALUES (?, ?, ?, ?, ?)', integration.id, req.user.id, rating, headline, body);
  res.status(201).json({ ok: true });
});

router.post('/api/integrations/:slug/install', requireAuth, (req, res) => {
  const integration = q.one('SELECT id FROM integrations WHERE slug = ?', req.params.slug);
  if (!integration) return res.status(404).json({ error: 'Not found' });
  q.run('UPDATE integrations SET installed = ? WHERE id = ?', req.body?.installed ? 1 : 0, integration.id);
  res.json({ ok: true });
});

export default router;
