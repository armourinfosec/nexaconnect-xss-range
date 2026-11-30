// Projects list: quick view modal.
import { api, h } from '../lib/dom.js';
import { openModal } from '../lib/common.js';

async function openQuickView(code, name) {
  const title = document.getElementById('qv-title');
  const body = document.getElementById('qv-body');
  if (!title || !body) return;
  title.textContent = name || code;
  body.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  openModal('quick-view-modal');
  try {
    const p = await api(`/api/projects/${encodeURIComponent(code)}/summary`);
    const tasks = p.tasks || {};
    body.replaceChildren(
      h('div', { class: 'project-meta mb-1' }, h('span', { class: 'badge badge-blue' }, p.status), `${p.team || ''}`, `Owner ${p.owner}`, p.due),
      h('p', {}, p.summary || 'No description.'),
      h('div', { class: 'progress mb-1' }, Object.assign(h('span'), { style: `width:${Number(p.progress) || 0}%` })),
      h('div', { class: 'grid grid-4 small' },
        h('div', {}, h('div', { class: 'muted' }, 'To do'), h('strong', {}, String(tasks.todo || 0))),
        h('div', {}, h('div', { class: 'muted' }, 'In progress'), h('strong', {}, String(tasks.in_progress || 0))),
        h('div', {}, h('div', { class: 'muted' }, 'Review'), h('strong', {}, String(tasks.review || 0))),
        h('div', {}, h('div', { class: 'muted' }, 'Done'), h('strong', {}, String(tasks.done || 0)))),
      h('div', { class: 'form-actions mt-2' }, h('a', { class: 'btn btn-primary btn-sm', href: `/projects/${encodeURIComponent(p.code)}` }, 'Open project'))
    );
  } catch {
    body.replaceChildren(h('p', { class: 'muted' }, 'Could not load this project.'));
  }
}

export function initProjects() {
  window.NC = window.NC || {};
  window.NC.quickView = (code, name) => openQuickView(code, name);
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-quick-view]');
    if (button) openQuickView(button.dataset.quickView, button.dataset.projectName);
  });
}
