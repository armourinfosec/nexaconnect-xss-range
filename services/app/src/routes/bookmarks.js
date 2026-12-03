// Bookmarks: the team's shared links. The list is drawn by the client from GET /api/v2/bookmarks.
import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript } from '../lib/html.js';

const router = Router();

export const BOOKMARK_PRESETS = [
  { title: 'Carrier portal', url: 'https://portal.halcyon-logistics.test/' },
  { title: 'On-call rota', url: 'https://wiki.halcyon-logistics.test/oncall' },
  { title: 'Design system', url: 'https://design.halcyon-logistics.test/' }
];

router.get('/bookmarks', requireAuth, (req, res) => {
  res.render('bookmarks', { title: 'Bookmarks', nav: 'bookmarks', page: 'bookmarks', presets: BOOKMARK_PRESETS, presetsJson: jsonForScript(BOOKMARK_PRESETS) });
});

export default router;
