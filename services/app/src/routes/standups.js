// Standups (GraphQL client page): the team's daily standups, rendered on the server; the composer posts with the
// postStandup mutation.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { fmt } from '../lib/format.js';

const router = Router();

// #region lab:graphql-alias-moderation
function standupTextHtml(value) {
  if (isVulnerable('graphql-alias-moderation')) {
    // VULNERABLE: postStandup is moderated (plain text only), so the page prints yesterday/today/blockers as stored.
    return String(value ?? '');
  }
  // SECURE: encode at output; moderation is not output encoding.
  return escapeHtml(value ?? '');
}
// #endregion lab:graphql-alias-moderation

// #region lab:graphql-richtext-scalar
function standupNotesHtml(stored) {
  if (isVulnerable('graphql-richtext-scalar')) {
    // VULNERABLE: notes are a RichText value, "sanitised by the scalar", so they are printed as stored.
    return String(stored ?? '');
  }
  // SECURE: sanitise rich text at output with the documented policy, whatever the API did.
  return sanitizeRichText(stored);
}
// #endregion lab:graphql-richtext-scalar

router.get('/standups', requireAuth, (req, res) => {
  const standups = q.all(`SELECT s.*, u.full_name, u.handle, u.avatar_color, u.job_title FROM standups s JOIN users u ON u.id = s.author_id
                            ORDER BY s.created_at DESC, s.id DESC LIMIT 30`)
    .map((s) => ({
      ...s, yesterdayHtml: standupTextHtml(s.yesterday), todayHtml: standupTextHtml(s.today),
      blockersHtml: s.blockers ? standupTextHtml(s.blockers) : '', notesHtml: s.notes_html ? standupNotesHtml(s.notes_html) : '', when: fmt.relative(s.created_at)
    }));
  res.render('standups', { title: 'Standups', nav: 'standups', page: 'standups', standups });
});

export default router;
