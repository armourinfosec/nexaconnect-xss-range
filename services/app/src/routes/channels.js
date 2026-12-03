// Channels: the workspace's team channels and their topics (set through the GraphQL API).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';

const router = Router();

// #region lab:graphql-string-escape-edge
function channelTopicHtml(topic) {
  if (isVulnerable('graphql-string-escape-edge')) {
    // VULNERABLE: topics may carry formatting and the edge rules keep markup out of topic changes, so the topic is
    // printed as stored.
    return topic;
  }
  // SECURE: the topic is sanitised with the rich-text policy at output.
  return sanitizeRichText(topic);
}
// #endregion lab:graphql-string-escape-edge

router.get('/channels', requireAuth, (req, res) => {
  const channels = q.all('SELECT c.*, u.full_name AS updated_by_name FROM channels c LEFT JOIN users u ON u.id = c.updated_by ORDER BY c.name')
    .map((c) => ({ ...c, topicHtml: channelTopicHtml(c.topic) }));
  res.render('channels', { title: 'Channels', nav: 'channels', page: 'channels', channels });
});

export default router;
