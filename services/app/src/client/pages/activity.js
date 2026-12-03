// Workspace activity: "Load older activity" continues from the page's cursor through GET /api/v2/activity.
import { h } from '../lib/dom.js';

export function initActivity() {
  const button = document.getElementById('activity-more');
  const list = document.getElementById('activity-list');
  if (!button || !list) return;
  let next = window.activityFeed?.next || '';
  button.addEventListener('click', async () => {
    if (!next) return;
    button.disabled = true;
    try {
      const res = await fetch(`/api/v2/activity?limit=10&cursor=${encodeURIComponent(next)}`, { credentials: 'same-origin' });
      const data = await res.json();
      for (const item of data.data || []) {
        list.append(h('div', { class: 'feed-item' },
          h('div', {}, h('div', {}, h('a', { href: `/people/${encodeURIComponent(item.actor.handle)}` }, h('strong', {}, item.actor.name)), ' ', item.summary),
            h('div', { class: 'meta' }, new Date(item.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })))));
      }
      next = data.next_cursor || '';
    } catch {
      next = '';
    }
    button.disabled = false;
    if (!next) button.replaceWith(h('span', { class: 'small muted' }, 'That is everything.'));
  });
}
