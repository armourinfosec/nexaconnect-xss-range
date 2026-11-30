// Profile page header (banner, presence) rendered from /api/people/:handle.
import { api, h } from '../lib/dom.js';

// #region lab:dom-profile-banner
function renderBanner(container, person) {
  const placeholder = container.querySelector('.profile-hero');
  if (!placeholder || !person.bannerUrl) return;
  if (LAB.domProfileBanner) {
    // VULNERABLE: the banner URL passed server-side validation (it parses as
    // an https URL) and is then placed inside a CSS url() inside a style
    // attribute inside an HTML string.
    placeholder.outerHTML = `<div class="profile-hero" style="background-image: url('${person.bannerUrl}')"></div>`;
    return;
  }
  // SECURE: build the element with DOM APIs and set the style through CSSOM
  // with a normalised https URL inside a quoted CSS string.
  let url;
  try { url = new URL(person.bannerUrl); } catch { return; }
  if (url.protocol !== 'https:') return;
  const hero = h('div', { class: 'profile-hero' });
  hero.style.backgroundImage = `url("${url.href.replace(/["\\\n\r]/g, (c) => encodeURIComponent(c))}")`;
  placeholder.replaceWith(hero);
}
// #endregion lab:dom-profile-banner

export async function initProfile() {
  const container = document.getElementById('profile-hero');
  if (!container) return;
  try {
    const person = await api(`/api/people/${encodeURIComponent(container.dataset.handle)}`);
    renderBanner(container, person);
  } catch { /* keep the default banner */ }
}

export function initCompose() {
  const draft = window.composeDraft;
  const body = document.getElementById('compose-body');
  if (draft && body && typeof draft.body === 'string' && !body.value) body.value = draft.body;
}
