// Kudos (GraphQL client page): recent kudos, rendered on the server, a filter that queries /graphql, and the
// composer for giving kudos (preset messages).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, jsonForScript } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { fmt } from '../lib/format.js';

const router = Router();

export const KUDOS_PRESETS = [
  'Thanks for the quick review!',
  'Great demo today.',
  'Thanks for jumping on that incident.',
  'Your write-up saved me hours.',
  'Thanks for the help with onboarding.'
];

// #region lab:graphql-kudos-mutation
function kudosMessageHtml(message) {
  if (isVulnerable('graphql-kudos-mutation')) {
    // VULNERABLE: the composer only offers preset messages, so the page treats every message as one of them and
    // prints it as stored. The mutation itself accepts any string.
    return String(message);
  }
  // SECURE: messages are user input whatever the composer offers: encode them for HTML.
  return escapeHtml(message);
}
// #endregion lab:graphql-kudos-mutation

// #region lab:graphql-suggestion-srcdoc
// Designed cards (cardHtml) are previewed in a frame of their own.
function cardFrameHtml(cardHtml) {
  if (!cardHtml) return '';
  if (isVulnerable('graphql-suggestion-srcdoc')) {
    // VULNERABLE: the card's HTML is encoded for the srcdoc attribute — correct for the attribute, but srcdoc *is*
    // an HTML document: the browser decodes the attribute and runs the card as a page of this origin.
    return `<iframe class="kudos-card" title="Kudos card" srcdoc="${escapeHtml(cardHtml)}"></iframe>`;
  }
  // SECURE: the card is sanitised with the rich-text policy, and the frame is sandboxed without scripts.
  return `<iframe class="kudos-card" title="Kudos card" sandbox srcdoc="${escapeHtml(sanitizeRichText(cardHtml))}"></iframe>`;
}
// #endregion lab:graphql-suggestion-srcdoc

router.get('/kudos', requireAuth, (req, res) => {
  const kudos = q.all(`SELECT k.*, f.full_name AS from_name, f.handle AS from_handle, f.avatar_color AS from_color, t.full_name AS to_name, t.handle AS to_handle
                         FROM kudos k JOIN users f ON f.id = k.from_id JOIN users t ON t.id = k.to_id ORDER BY k.created_at DESC, k.id DESC LIMIT 30`)
    .map((k) => ({ ...k, messageHtml: kudosMessageHtml(k.message), cardHtml: cardFrameHtml(k.card_html), when: fmt.relative(k.created_at) }));
  const people = q.all('SELECT handle, full_name FROM users WHERE id <> ? ORDER BY full_name', req.user.id);
  const teams = q.all('SELECT slug, name FROM teams ORDER BY name');
  res.render('kudos', { title: 'Kudos', nav: 'kudos', page: 'kudos', kudos, people, teams, presetsJson: jsonForScript(KUDOS_PRESETS), presets: KUDOS_PRESETS });
});

export default router;
