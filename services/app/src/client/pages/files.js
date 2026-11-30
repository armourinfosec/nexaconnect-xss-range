// Files: client-side folder routing (#/folder/<name>), listing and renaming.
import { api, h } from '../lib/dom.js';
import { openModal } from '../lib/common.js';

const TYPE_COLORS = { 'image/svg+xml': '#7c3aed', 'image/png': '#0891b2', 'image/jpeg': '#0891b2', 'application/pdf': '#dc2626', 'text/csv': '#16a34a', 'text/plain': '#475569', 'text/markdown': '#475569' };

function currentFolder() {
  const match = location.hash.match(/^#\/folder\/(.*)$/);
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

// #region lab:dom-files-hash-route
function renderBreadcrumbs(folder) {
  const crumbs = document.getElementById('file-crumbs');
  if (LAB.domFilesHashRoute) {
    // VULNERABLE: the folder name from the URL fragment is written as HTML.
    crumbs.innerHTML = folder ? `<a href="#/">All files</a> <span class="muted">/</span> ${folder}` : 'All files';
    return;
  }
  // SECURE: the fragment is data; it is only ever inserted as text.
  crumbs.replaceChildren(...(folder ? [h('a', { href: '#/' }, 'All files'), ' ', h('span', { class: 'muted' }, '/'), ' ', folder] : ['All files']));
}
// #endregion lab:dom-files-hash-route

function extensionLabel(name) {
  const ext = name.includes('.') ? name.split('.').pop() : 'file';
  return ext.slice(0, 4);
}

function fileRow(file, refresh) {
  const icon = h('span', { class: 'file-icon' }, extensionLabel(file.name));
  icon.style.background = TYPE_COLORS[file.type] || '#64748b';
  const nameCell = h('td', {}, h('div', { class: 'flex' }, icon, h('div', {},
    h('a', { class: 'list-title', href: file.openable ? `/files/${file.id}/raw` : `/files/${file.id}/download`, 'data-open-file': file.id }, file.name),
    h('div', { class: 'small muted' }, file.project ? `${file.type} · ${file.project.name}` : file.type))));
  const actions = h('td', { class: 'right nowrap' },
    file.openable ? h('a', { class: 'btn btn-ghost btn-sm', href: `/files/${file.id}/raw`, 'data-open-file': file.id }, 'Open') : null,
    h('a', { class: 'btn btn-ghost btn-sm', href: `/files/${file.id}/download` }, 'Download'));
  if (file.mine) {
    const rename = h('button', { class: 'btn btn-ghost btn-sm', type: 'button', 'data-rename': file.id }, 'Rename');
    rename.addEventListener('click', () => {
      const input = h('input', { class: 'input', value: file.name, maxlength: '120', style: 'min-height:30px;height:30px' });
      const save = h('button', { class: 'btn btn-primary btn-sm', type: 'button', 'data-rename-save': file.id }, 'Save');
      nameCell.replaceChildren(h('div', { class: 'flex' }, input, save));
      input.focus();
      const commit = async () => {
        try { await api(`/api/files/${file.id}/rename`, { method: 'POST', body: { name: input.value } }); } finally { refresh(); }
      };
      save.addEventListener('click', commit);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
    });
    actions.append(rename);
  }
  return h('tr', { 'data-file-id': file.id }, nameCell,
    h('td', { class: 'hide-sm small' }, file.folder), h('td', { class: 'hide-sm small' }, file.owner),
    h('td', { class: 'hide-sm small' }, file.size), h('td', { class: 'small muted nowrap' }, file.when), actions);
}

async function loadFiles() {
  const folder = currentFolder();
  renderBreadcrumbs(folder);
  document.querySelectorAll('#folder-nav a').forEach((a) => a.classList.toggle('active', a.dataset.folder === folder));
  const rows = document.getElementById('file-rows');
  try {
    const files = await api(`/api/files${folder ? `?folder=${encodeURIComponent(folder)}` : ''}`);
    document.getElementById('file-count').textContent = `${files.length} file${files.length === 1 ? '' : 's'}`;
    rows.replaceChildren(...(files.length ? files.map((f) => fileRow(f, loadFiles)) : [h('tr', {}, h('td', { colspan: '6', class: 'muted' }, 'This folder is empty.'))]));
  } catch {
    rows.replaceChildren(h('tr', {}, h('td', { colspan: '6', class: 'muted' }, 'Could not load files.')));
  }
}

export function initFiles() {
  document.querySelector('[data-action="open-upload"]')?.addEventListener('click', () => {
    const folder = currentFolder();
    const select = document.getElementById('upload-folder');
    if (folder && select && [...select.options].some((o) => o.value === folder)) select.value = folder;
    openModal('upload-modal');
  });
  window.addEventListener('hashchange', loadFiles);
  loadFiles();
}
