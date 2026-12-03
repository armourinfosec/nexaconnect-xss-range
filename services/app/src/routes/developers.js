// Developers: the personal API key, where each API lives, and an in-browser API console.
import { Router } from 'express';
import { q, newApiKey } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';

const router = Router();

export const API_ENTRY_POINTS = {
  rest: { base: '/api/v2', docs: '/api/v2/openapi.json' },
  soap: [
    { name: 'DirectorySync', description: 'Legacy HR directory: contact details, directory notes, partner contacts from the CRM and profile cards.', endpoint: '/soap/DirectorySync' },
    { name: 'CalendarSync', description: 'Legacy calendar sync: desktop calendar connectors (SOAP 1.1) and meeting-room panels (SOAP 1.2) publish events.', endpoint: '/soap/CalendarSync' }
  ],
  graphql: { description: 'The API of the newer web client: kudos and daily standups. POST a JSON body with a query (and variables); the schema can be explored in the browser.', endpoint: '/graphql' }
};

router.get('/developers', requireAuth, (req, res) => {
  const key = q.one('SELECT token, created_at, last_used_at FROM api_keys WHERE user_id = ?', req.user.id);
  res.render('developers/index', {
    title: 'Developers', nav: 'developers', page: 'developers', key, origin: `${req.protocol}://${req.get('host')}`,
    entry: API_ENTRY_POINTS, regenerated: req.query.regenerated === '1'
  });
});

router.post('/developers/api-key', requireAuth, (req, res) => {
  q.run(`UPDATE api_keys SET token = ?, created_at = datetime('now'), last_used_at = NULL WHERE user_id = ?`, newApiKey(), req.user.id);
  res.redirect('/developers?regenerated=1');
});

router.get('/developers/console', requireAuth, (req, res) => {
  res.render('developers/console', { title: 'API console', nav: 'developers', page: 'api-console' });
});

export default router;
