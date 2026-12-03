// Directory: partner contacts synced from the CRM (DirectorySync SyncContacts), drawn from the page's JSON block.
import { h } from '../lib/dom.js';

// #region lab:soap-sync-extensions
// Each contact's extra CRM fields (Extensions/Extension: Label, Value) are listed under its name.
function extensionList(extensions) {
  if (LAB.soapSyncExtensions) {
    // VULNERABLE: the list is built as an HTML string from the synced labels and values.
    const list = document.createElement('dl');
    list.className = 'contact-extensions';
    list.innerHTML = extensions.map((x) => `<dt>${x.label}</dt><dd>${x.value}</dd>`).join('');
    return list;
  }
  // SECURE: every label and value is a text node.
  return h('dl', { class: 'contact-extensions' }, extensions.flatMap((x) => [h('dt', {}, x.label), h('dd', {}, x.value)]));
}
// #endregion lab:soap-sync-extensions

function contactCard(c) {
  return h('div', { class: 'partner-contact' },
    h('div', { class: 'list-title small' }, c.name),
    h('div', { class: 'small muted' }, [c.company, c.email, c.phone].filter(Boolean).join(' · ')),
    c.extensions.length ? extensionList(c.extensions) : null,
    h('div', { class: 'small muted' }, `Synced by ${c.syncedBy} · ${c.synced}`));
}

export function initDirectory() {
  const root = document.getElementById('partner-contacts');
  if (!root) return;
  let data = { contacts: [] };
  try { data = JSON.parse(document.getElementById('directory-data')?.textContent || '{}'); } catch { /* keep empty */ }
  const contacts = Array.isArray(data.contacts) ? data.contacts : [];
  root.replaceChildren(...(contacts.length ? contacts.map((c) => contactCard({ ...c, extensions: Array.isArray(c.extensions) ? c.extensions : [] })) : [h('div', { class: 'small muted' }, 'No partner contacts yet.')]));
}
