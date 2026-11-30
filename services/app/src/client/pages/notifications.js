// Notification center.
import { api, avatarEl, avatarHtml, h } from '../lib/dom.js';

const VERBS = { mention: 'mentioned you in', reply: 'replied in', task: 'updated a task in', ticket: 'updated ticket', system: 'posted in', access: 'requested access:' };

// #region lab:dom-notification-center
function notificationItem(n) {
  const verb = VERBS[n.kind] || 'notified you about';
  if (LAB.domNotificationCenter) {
    // VULNERABLE: the notification is assembled as an HTML string, including
    // the excerpt of what another user wrote.
    const wrapper = document.createElement('div');
    wrapper.innerHTML =
      `<a class="feed-item" href="${n.link}" data-id="${n.id}" style="${n.unread ? 'background:#f5f7ff' : ''}">
        ${n.actor ? avatarHtml(n.actor) : '<span class="avatar avatar-sm" style="background:#4f46e5">N</span>'}
        <div class="grow"><div><strong>${n.actor ? n.actor.name : 'NexaConnect'}</strong> ${verb} <strong>${n.title}</strong></div>
        <div class="small" style="color:var(--text-2)">${n.excerpt}</div><div class="meta">${n.when}</div></div>
        ${n.unread ? '<span class="badge badge-blue">New</span>' : ''}
      </a>`;
    return wrapper.firstElementChild;
  }
  // SECURE: DOM construction with text nodes for every user-controlled value.
  return h('a', { class: 'feed-item', href: n.link, 'data-id': n.id, style: n.unread ? 'background:#f5f7ff' : null },
    n.actor ? avatarEl(n.actor) : avatarEl({ initials: 'N', color: '#4f46e5', name: 'NexaConnect' }),
    h('div', { class: 'grow' },
      h('div', {}, h('strong', {}, n.actor ? n.actor.name : 'NexaConnect'), ` ${verb} `, h('strong', {}, n.title)),
      h('div', { class: 'small', style: 'color:var(--text-2)' }, n.excerpt),
      h('div', { class: 'meta' }, n.when)),
    n.unread ? h('span', { class: 'badge badge-blue' }, 'New') : null);
}
// #endregion lab:dom-notification-center

async function load(filter) {
  const list = document.getElementById('notification-list');
  try {
    const items = await api(`/api/notifications${filter === 'unread' ? '?filter=unread' : ''}`);
    list.replaceChildren(...(items.length ? items.map(notificationItem) : [h('div', { class: 'empty-state' }, 'You’re all caught up.')]));
  } catch {
    list.replaceChildren(h('div', { class: 'empty-state' }, 'Could not load notifications.'));
  }
}

export function initNotifications() {
  const tabs = document.getElementById('notification-tabs');
  tabs?.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-filter]');
    if (!tab) return;
    event.preventDefault();
    tabs.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a === tab));
    load(tab.dataset.filter);
  });
  document.getElementById('mark-all-read')?.addEventListener('click', async () => {
    await api('/api/notifications/read-all', { method: 'POST', body: {} });
    document.querySelectorAll('#bell .dot').forEach((d) => d.remove());
    load('all');
  });
  load(location.hash === '#unread' ? 'unread' : 'all');
}
