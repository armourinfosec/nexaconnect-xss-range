// Bookmarks: the list is drawn from GET /api/v2/bookmarks; the form adds one of the common tools.
import { api, h } from '../lib/dom.js';

// #region lab:rest-bookmark-scheme-tab
function bookmarkLink(b) {
  const a = h('a', { class: 'bookmark-link', rel: 'noopener' }, b.title);
  if (LAB.restBookmarkSchemeTab) {
    // VULNERABLE: the API checked the URL, so it is used as it is.
    a.href = b.url;
  } else {
    // SECURE: parse the URL as the browser will and link only http(s) URLs.
    let parsed = null;
    try { parsed = new URL(b.url); } catch { /* not a URL */ }
    if (parsed && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) a.href = parsed.href;
  }
  return a;
}
// #endregion lab:rest-bookmark-scheme-tab

async function load(list) {
  const { data } = await api('/api/v2/bookmarks');
  list.replaceChildren(...(data.length ? data.map((b) => h('li', { class: 'list-item' },
    h('div', { class: 'grow' }, bookmarkLink(b), h('div', { class: 'small muted' }, `${b.owner?.name || ''}`)))) : [h('li', { class: 'small muted' }, 'No bookmarks yet.')]));
}

export function initBookmarks() {
  const list = document.getElementById('bookmark-list');
  const presets = JSON.parse(document.getElementById('bookmark-presets').textContent);
  const status = document.getElementById('bookmark-status');
  load(list).catch(() => { list.replaceChildren(h('li', { class: 'small muted' }, 'Bookmarks could not be loaded.')); });
  document.getElementById('bookmark-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const preset = presets[Number(document.getElementById('bookmark-preset').value)];
    status.textContent = 'Adding…';
    try {
      await api('/api/v2/bookmarks', { method: 'POST', body: preset });
      status.textContent = 'Added.';
      await load(list);
    } catch {
      status.textContent = 'Not added.';
    }
  });
}
