// Help center: client-side article search with a recent-searches list.
import { api, h } from '../lib/dom.js';

const STORAGE_KEY = 'nc.help.recent';

function loadRecent() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').filter((t) => typeof t === 'string'); } catch { return []; }
}

function saveRecent(term) {
  const list = [term, ...loadRecent().filter((t) => t.toLowerCase() !== term.toLowerCase())].slice(0, 6);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
  return list;
}

// #region lab:dom-help-search-history
function renderRecent(list) {
  const ul = document.getElementById('help-recent');
  document.getElementById('help-recent-empty').hidden = list.length > 0;
  ul.textContent = '';
  for (const term of list) {
    if (LAB.domHelpSearchHistory) {
      // VULNERABLE: stored search terms are inserted as HTML.
      ul.insertAdjacentHTML('beforeend', `<li><a href="/support/help?q=${encodeURIComponent(term)}">${term}</a></li>`);
    } else {
      // SECURE: build the element and assign the term as text.
      ul.append(h('li', {}, h('a', { href: `/support/help?q=${encodeURIComponent(term)}` }, term)));
    }
  }
}
// #endregion lab:dom-help-search-history

async function search(term) {
  const card = document.getElementById('help-results-card');
  const results = document.getElementById('help-results');
  document.getElementById('help-results-title').textContent = `Results for “${term}”`;
  card.hidden = false;
  results.replaceChildren(h('li', { class: 'muted small' }, 'Searching…'));
  try {
    const articles = await api(`/api/help/search?q=${encodeURIComponent(term)}`);
    results.replaceChildren(...(articles.length
      ? articles.map((a) => h('li', {}, h('div', { class: 'grow' }, h('a', { class: 'list-title', href: `/support/help/${encodeURIComponent(a.slug)}` }, a.title), h('div', { class: 'small muted' }, a.summary)), h('span', { class: 'badge badge-gray' }, a.category)))
      : [h('li', { class: 'muted small' }, 'No articles found. Try different words or raise a ticket.')]));
  } catch {
    results.replaceChildren(h('li', { class: 'muted small' }, 'Search is unavailable right now.'));
  }
}

export function initHelp() {
  const term = (new URLSearchParams(location.search).get('q') || '').trim();
  const input = document.getElementById('help-q');
  if (input) input.value = term;
  renderRecent(term ? saveRecent(term) : loadRecent());
  if (term) search(term);
  document.getElementById('help-clear-recent')?.addEventListener('click', () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    renderRecent([]);
  });
}
