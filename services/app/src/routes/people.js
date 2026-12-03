import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, jsonForScript, safeUrl } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';
import { profileLinks } from '../api/rest.js';

const router = Router();

/** The member's directory card from the HR directory sync, or null. */
function directoryCard(userId) {
  const row = q.one('SELECT headline, pronouns, office, card_html FROM profile_cards WHERE user_id = ?', userId);
  return row ? { headline: row.headline, pronouns: row.pronouns, office: row.office, html: row.card_html } : null;
}
const AVAILABILITY_LABELS = { busy: 'Busy', away: 'Away', out_of_office: 'Out of office' };

// #region lab:rest-availability-note
// Availability is set from the mobile app (PUT /api/v2/me/availability; the web app has no form for it) and
// shown on the directory cards.
function availabilityHtml(p) {
  const label = AVAILABILITY_LABELS[p.availability_state];
  if (!label && !p.availability_note) return '';
  const until = label && p.availability_until ? ` until ${fmt.shortDate(p.availability_until)}` : '';
  const badge = label ? `<span class="badge badge-amber">${label}${until}</span> ` : '';
  if (isVulnerable('rest-availability-note')) {
    // VULNERABLE: the note goes into the card as the API received it ("the app only sends plain text").
    return `${badge}<span class="availability-note">${p.availability_note}</span>`;
  }
  // SECURE: encode the note like every other profile field.
  return `${badge}<span class="availability-note">${escapeHtml(p.availability_note)}</span>`;
}
// #endregion lab:rest-availability-note

router.get('/people', requireAuth, (req, res) => {
  const people = q.all(
    `SELECT u.handle, u.full_name, u.job_title, u.department, u.location, u.avatar_color, u.status_text, u.last_seen_at,
            u.availability_state, u.availability_until, u.availability_note
       FROM users u ORDER BY u.full_name`).map((p) => ({ ...p, availabilityHtml: availabilityHtml(p) }));
  res.render('people/index', { title: 'People', nav: 'people', page: 'people', people });
});

// #region lab:filter-website-scheme
function websiteLinkHtml(website) {
  if (!website) return '';
  const label = escapeHtml(website.replace(/^[a-z]+:\/\//i, '').replace(/\/$/, ''));
  if (isVulnerable('filter-website-scheme')) {
    // VULNERABLE: the value is HTML-encoded for the attribute, but the URL
    // scheme is whatever passed the blocklist at save time.
    return `<a href="${escapeHtml(website)}" id="profile-website">${label}</a>`;
  }
  // SECURE: parse the URL and only link http(s); re-check at output time.
  const href = safeUrl(website, { allowRelative: false, schemes: ['http:', 'https:'] });
  return href ? `<a href="${escapeHtml(href)}" id="profile-website" rel="noopener noreferrer nofollow">${label}</a>` : label;
}
// #endregion lab:filter-website-scheme

router.get('/people/:handle', requireAuth, (req, res, next) => {
  const person = q.one('SELECT * FROM users WHERE handle = ?', req.params.handle);
  if (!person) return next();
  const teams = q.all(`SELECT t.slug, t.name, t.color, tm.role FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE tm.user_id = ?`, person.id);
  const projects = q.all(
    `SELECT p.code, p.name, p.status, pm.role FROM project_members pm JOIN projects p ON p.id = pm.project_id
      WHERE pm.user_id = ? ORDER BY p.status = 'completed', p.updated_at DESC LIMIT 6`, person.id);
  const activity = q.all('SELECT summary_html, created_at FROM activity WHERE actor_id = ? ORDER BY created_at DESC LIMIT 5', person.id);
  res.render('people/show', {
    title: person.full_name, nav: 'people', page: 'profile', person, teams, projects, activity,
    websiteHtml: websiteLinkHtml(person.website), isMe: person.id === req.user.id,
    cardJson: jsonForScript({ handle: person.handle, own: person.id === req.user.id, links: profileLinks(person.id), card: directoryCard(person.id) })
  });
});

// Profile header data rendered by the client-side profile component.
router.get('/api/people/:handle', requireAuth, (req, res) => {
  const p = q.one('SELECT * FROM users WHERE handle = ?', req.params.handle);
  if (!p) return res.status(404).json({ error: 'Not found' });
  res.json({
    handle: p.handle, name: p.full_name, title: p.job_title, department: p.department, location: p.location,
    status: p.status_text, color: p.avatar_color, initials: fmt.initials(p.full_name), bannerUrl: p.banner_url,
    lastSeen: p.last_seen_at ? fmt.relative(p.last_seen_at) : 'never'
  });
});

export default router;
