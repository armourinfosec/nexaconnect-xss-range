import { Router } from 'express';
import { requireAuth } from '../lib/auth.js';
import { safeUrl, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';

const router = Router();

// Outbound-link interstitial: "You are leaving NexaConnect".
router.get('/go', requireAuth, (req, res) => {
  const next = str(req.query.next).trim().slice(0, 1000);
  let target = null;
  // #region lab:reflected-redirect-url
  if (isVulnerable('reflected-redirect-url')) {
    // VULNERABLE: the check rejects characters used in HTML injection, and the
    // template encodes the attribute — but the URL scheme is never checked.
    target = next && !/[<>"'`]/.test(next) ? next : null;
  } else {
    // SECURE: parse the URL and allow only http(s) or same-site paths.
    target = safeUrl(next, { allowRelative: true, schemes: ['http:', 'https:'] });
  }
  // #endregion lab:reflected-redirect-url
  let host = '';
  try { host = new URL(target, 'http://x.invalid').host; } catch { host = ''; }
  res.render('go', { title: 'Leaving NexaConnect', nav: '', page: 'go', target, host: host === 'x.invalid' ? 'another NexaConnect page' : host, raw: next });
});

export default router;
