// Spotlight: posts about people and projects, drawn by a React widget from the GraphQL API (spotlightPosts).
import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';

const router = Router();

router.get('/spotlight', requireAuth, (req, res) => {
  res.render('spotlight', { title: 'Spotlight', nav: 'spotlight', page: 'spotlight' });
});

export default router;
