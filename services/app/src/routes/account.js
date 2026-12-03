import { Router } from 'express';
import sanitizeHtml from 'sanitize-html';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { safeUrl, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { hashPassword, verifyPassword } from '../lib/passwords.js';

const router = Router();
const TIMEZONES = ['UTC', 'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Paris', 'Europe/Berlin', 'Europe/Amsterdam', 'Europe/Zurich', 'Europe/Oslo', 'America/New_York', 'Asia/Singapore'];

// #region lab:stored-self-signature
// The e-mail signature supports simple formatting and is previewed on the
// account page.
function signaturePreviewHtml(signature) {
  if (isVulnerable('stored-self-signature')) {
    // VULNERABLE: stored HTML is rendered as-is.
    return signature;
  }
  // SECURE: a strict allowlist for signature formatting.
  return sanitizeHtml(signature, {
    allowedTags: ['b', 'strong', 'i', 'em', 'u', 'br', 'a', 'span'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['https', 'mailto']
  });
}
// #endregion lab:stored-self-signature

// #region lab:filter-website-scheme
function validateWebsite(website) {
  if (!website) return null;
  if (isVulnerable('filter-website-scheme')) {
    // VULNERABLE: a case-sensitive blocklist of one dangerous prefix.
    return website.startsWith('javascript:') ? 'Website must be a normal web address.' : null;
  }
  // SECURE: parse and allow only http and https.
  return safeUrl(website, { allowRelative: false, schemes: ['http:', 'https:'] }) ? null : 'Website must start with http:// or https://';
}
// #endregion lab:filter-website-scheme

function validateBanner(bannerUrl) {
  if (!bannerUrl) return null;
  // Input validation: the banner must be an absolute https URL.
  try {
    const url = new URL(bannerUrl);
    return url.protocol === 'https:' ? null : 'Banner images must use https://';
  } catch {
    return 'Banner image must be a valid URL.';
  }
}

function renderProfile(res, req, extra = {}) {
  const me = q.one('SELECT * FROM users WHERE id = ?', req.user.id);
  res.render('account/profile', {
    title: 'Account settings', nav: '', page: 'account', me, timezones: TIMEZONES,
    signatureHtml: signaturePreviewHtml(me.email_signature), saved: req.query.saved === '1', error: '', ...extra
  });
}

router.get('/account', requireAuth, (req, res) => res.redirect('/account/profile'));
router.get('/account/profile', requireAuth, (req, res) => renderProfile(res, req));

router.post('/account/profile', requireAuth, (req, res) => {
  const v = {
    full_name: str(req.body.full_name).trim().slice(0, 80),
    job_title: str(req.body.job_title).trim().slice(0, 80),
    department: str(req.body.department).trim().slice(0, 80),
    location: str(req.body.location).trim().slice(0, 80),
    phone: str(req.body.phone).trim().slice(0, 40),
    timezone: TIMEZONES.includes(str(req.body.timezone)) ? str(req.body.timezone) : 'UTC',
    bio: str(req.body.bio).trim().slice(0, 600),
    website: str(req.body.website).trim().slice(0, 300),
    banner_url: str(req.body.banner_url).trim().slice(0, 300),
    status_text: str(req.body.status_text).trim().slice(0, 80),
    email_signature: str(req.body.email_signature).trim().slice(0, 600)
  };
  const error = (!v.full_name && 'Your name cannot be empty.') || validateWebsite(v.website) || validateBanner(v.banner_url);
  if (error) return renderProfile(res.status(400), req, { error });
  q.run(
    `UPDATE users SET full_name = ?, job_title = ?, department = ?, location = ?, phone = ?, timezone = ?, bio = ?, website = ?,
            banner_url = ?, status_text = ?, email_signature = ? WHERE id = ?`,
    v.full_name, v.job_title, v.department, v.location, v.phone, v.timezone, v.bio, v.website, v.banner_url, v.status_text, v.email_signature, req.user.id);
  q.run(`INSERT INTO audit_log (actor_id, action, detail) VALUES (?, 'profile.updated', 'Updated profile details')`, req.user.id);
  res.redirect('/account/profile?saved=1');
});

// The Security tab also shows the member's personal API key (managed on the Developers page).
router.use('/account/security', (req, res, next) => {
  if (req.user) res.locals.apiKey = q.one('SELECT token FROM api_keys WHERE user_id = ?', req.user.id)?.token || '';
  next();
});

router.get('/account/security', requireAuth, (req, res) => {
  const sessions = q.all('SELECT created_at, user_agent, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC', req.user.id);
  res.render('account/security', { title: 'Security', nav: '', page: 'account', sessions, message: '', error: '' });
});

router.post('/account/security', requireAuth, (req, res) => {
  const me = q.one('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  const sessions = q.all('SELECT created_at, user_agent, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC', req.user.id);
  const current = str(req.body.current_password);
  const next = str(req.body.new_password);
  if (!verifyPassword(current, me.password_hash)) return res.status(400).render('account/security', { title: 'Security', nav: '', page: 'account', sessions, message: '', error: 'Your current password is incorrect.' });
  if (next.length < 10) return res.status(400).render('account/security', { title: 'Security', nav: '', page: 'account', sessions, message: '', error: 'New passwords must be at least 10 characters.' });
  q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), req.user.id);
  res.render('account/security', { title: 'Security', nav: '', page: 'account', sessions, message: 'Password updated.', error: '' });
});

export default router;
