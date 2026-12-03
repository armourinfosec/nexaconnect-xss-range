// Releases: the release notes the teams publish through the REST API (POST /api/v2/releases).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';

const router = Router();

// #region lab:rest-release-notes-duplicate-keys
function notesHtml(notes) {
  if (isVulnerable('rest-release-notes-duplicate-keys')) {
    // VULNERABLE: markup in a release note is blocked by the edge rules and scripts are stripped by the API, so the
    // page prints the note as it is stored.
    return String(notes ?? '');
  }
  // SECURE: release notes are text: encode them for HTML.
  return escapeHtml(notes ?? '');
}
// #endregion lab:rest-release-notes-duplicate-keys

router.get('/releases', requireAuth, (req, res) => {
  const releases = q.all(`SELECT r.*, u.full_name, u.avatar_color FROM releases r JOIN users u ON u.id = r.author_id ORDER BY r.created_at DESC, r.id DESC LIMIT 50`)
    .map((r) => ({ ...r, notesHtml: notesHtml(r.notes), when: fmt.relative(r.created_at) }));
  res.render('releases', { title: 'Releases', nav: 'releases', page: 'releases', releases });
});

export default router;
