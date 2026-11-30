// Team workspace page: live stats via the "NexaView" template helper and
// the people grid.
import { api, avatarEl, avatarHtml, h } from '../lib/dom.js';

// #region lab:framework-client-template
// NexaView: a lightweight client-side template engine. {{ expression }}
// placeholders inside a [data-nx-template] region are filled from a JSON
// scope embedded in the page.
const BLOCKED_GLOBALS = ['window', 'self', 'globalThis', 'document', 'location', 'top', 'parent', 'frames', 'opener',
  'alert', 'confirm', 'prompt', 'print', 'eval', 'Function', 'fetch', 'XMLHttpRequest', 'setTimeout', 'setInterval',
  'localStorage', 'sessionStorage', 'navigator', 'importScripts'];

function evaluateExpression(expression, scope) {
  if (LAB.frameworkClientTemplate) {
    // VULNERABLE: expressions are compiled to functions. Shadowing a list of
    // globals is not a sandbox — every object still reaches Function via
    // its constructor chain.
    const sandbox = Object.assign({}, scope);
    for (const name of BLOCKED_GLOBALS) sandbox[name] = undefined;
    try {
      // eslint-disable-next-line no-new-func
      return new Function('scope', `with (scope) { return (${expression}); }`)(sandbox);
    } catch {
      return '';
    }
  }
  // SECURE: only plain property paths such as "stats.members" are supported,
  // and only the scope's own properties are read. Nothing is evaluated.
  if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(expression)) return null;
  return expression.split('.').reduce(
    (obj, key) => (obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined), scope);
}

function compileTemplate(region, scope) {
  // SECURE builds bind only elements that opt in with [data-nx-bind]; user
  // content elsewhere in the region is never treated as a template.
  const roots = LAB.frameworkClientTemplate ? [region] : [...region.querySelectorAll('[data-nx-bind]')];
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.nodeValue.includes('{{')) continue;
      node.nodeValue = node.nodeValue.replace(/\{\{\s*([\s\S]+?)\s*\}\}/g, (match, expr) => {
        const value = evaluateExpression(expr.trim(), scope);
        if (value === null) return match;
        return value === undefined ? '' : String(value);
      });
    }
  }
}
// #endregion lab:framework-client-template

// #region lab:stored-team-member-cards
// People grid on team pages, built from /api/teams/:slug/members.
function renderMemberCards(grid, members) {
  grid.textContent = '';
  if (LAB.storedTeamMemberCards) {
    // VULNERABLE: profile fields are interpolated into an HTML string. The
    // same bio is safely encoded on the profile page, but this component
    // builds markup by hand.
    for (const m of members) {
      grid.insertAdjacentHTML('beforeend',
        `<article class="member-card">
          <div class="who">${avatarHtml(m)}<div><a class="list-title" href="/people/${m.handle}">${m.name}</a><div class="small muted">${m.title}</div></div></div>
          ${m.status ? `<div class="small"><span class="dot-status" style="background:#22c55e"></span> ${m.status}</div>` : ''}
          <p class="bio mb-0">${m.bio}</p>
          ${m.role === 'lead' ? '<div><span class="badge badge-blue">Team lead</span></div>' : ''}
        </article>`);
    }
    return;
  }
  // SECURE: build the card with DOM APIs; user data only ever becomes text.
  for (const m of members) {
    grid.append(h('article', { class: 'member-card' },
      h('div', { class: 'who' }, avatarEl(m), h('div', {}, h('a', { class: 'list-title', href: `/people/${encodeURIComponent(m.handle)}` }, m.name), h('div', { class: 'small muted' }, m.title))),
      m.status ? h('div', { class: 'small' }, h('span', { class: 'dot-status', style: 'background:#22c55e' }), ' ', m.status) : null,
      h('p', { class: 'bio mb-0' }, m.bio),
      m.role === 'lead' ? h('div', {}, h('span', { class: 'badge badge-blue' }, 'Team lead')) : null));
  }
}
// #endregion lab:stored-team-member-cards

export async function initTeam() {
  const region = document.querySelector('[data-nx-template]');
  if (region) {
    let scope = {};
    try { scope = JSON.parse(document.getElementById(region.dataset.nxScope)?.textContent || '{}'); } catch { scope = {}; }
    compileTemplate(region, scope);
  }
  const grid = document.getElementById('member-grid');
  if (grid) {
    try {
      renderMemberCards(grid, await api(`/api/teams/${encodeURIComponent(grid.dataset.team)}/members`));
    } catch {
      grid.textContent = 'Could not load team members.';
    }
  }
}
