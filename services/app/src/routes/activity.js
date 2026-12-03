// Workspace activity, page by page. The page is a client of GET /api/v2/activity: it opens at the position of
// a cursor from that API (so "older" links can be shared) and hands its state to the page script.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { fmt } from '../lib/format.js';
import { activityPage, decodeCursor } from '../api/rest.js';

const router = Router();
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

/** Escape a value for a single-quoted JavaScript string. */
function jsString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n');
}

// #region lab:rest-activity-cursor
// The page script needs the feed position (before, team) and the next cursor for "Older activity".
function feedStateScript(cursorState, next) {
  if (isVulnerable('rest-activity-cursor')) {
    // VULNERABLE: the cursor came from our own API, so its fields are trusted. They are escaped for a
    // JavaScript string (quotes, backslashes) — but the string sits inside an HTML <script> element, and the
    // HTML parser ends that element at the first "</script>", whatever JavaScript thinks.
    return `window.activityFeed = { before: '${jsString(cursorState.before ?? '')}', team: '${jsString(cursorState.team ?? '')}', next: '${jsString(next ?? '')}' };`;
  }
  // SECURE: a decoded cursor is untrusted input. Accept only the shapes the API issues, then serialise the
  // state as JSON with <, > and & escaped for the HTML parser.
  const before = typeof cursorState.before === 'string' && ISO_TIME.test(cursorState.before) ? cursorState.before : '';
  const team = typeof cursorState.team === 'string' && q.one('SELECT 1 FROM teams WHERE slug = ?', cursorState.team) ? cursorState.team : '';
  return `window.activityFeed = ${jsonForScript({ before, team, next: next ?? '' })};`;
}
// #endregion lab:rest-activity-cursor

router.get('/activity', requireAuth, (req, res) => {
  let state = { before: null, team: str(req.query.team) || null };
  let cursorError = '';
  if (req.query.cursor) {
    const decoded = decodeCursor(str(req.query.cursor));
    if (decoded && decoded.v === 1) state = { before: decoded.before ?? null, team: decoded.team ?? null };
    else cursorError = 'That link to older activity is no longer valid. Showing the latest activity.';
  }
  const page = activityPage({ before: typeof state.before === 'string' ? state.before : null, team: typeof state.team === 'string' ? state.team : null, limit: 10 });
  const items = page.items.map((a) => ({
    actor: { full_name: a.full_name, handle: a.handle, avatar_color: a.avatar_color },
    summaryHtml: sanitizeRichText(a.summary_html), when: fmt.relative(a.created_at)
  }));
  const teams = q.all('SELECT slug, name FROM teams ORDER BY name');
  const beforeLabel = typeof state.before === 'string' && ISO_TIME.test(state.before) ? fmt.dateTime(state.before) : '';
  res.render('activity', {
    title: 'Activity', nav: 'dashboard', page: 'activity', items, teams, team: typeof state.team === 'string' ? state.team : '',
    beforeLabel, cursorError, next: page.next, stateScript: feedStateScript(state, page.next)
  });
});

export default router;
