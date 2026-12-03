// Draft previews: the mobile app's composer saves drafts through the GraphQL API; a preview link
// (/drafts/preview#<draft id>) opens one in the browser. The page loads the draft itself.
import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';

const router = Router();

router.get('/drafts/preview', requireAuth, (req, res) => {
  res.render('drafts/preview', { title: 'Draft preview', nav: '', page: 'draft-preview' });
});

export default router;
