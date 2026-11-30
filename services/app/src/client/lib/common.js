// Behaviour shared by every page: navigation, menus, modals, editor, forms.
import DOMPurify from 'dompurify';
import { h } from './dom.js';

export function purgeStaleClientState() {
  // Cached client state belongs to one workspace data version. When the
  // workspace is restored from a backup the version changes and local
  // caches (recent searches, drafts) are dropped.
  const instance = document.documentElement.dataset.instance;
  try {
    if (instance && localStorage.getItem('nc.instance') !== instance) {
      Object.keys(localStorage).filter((k) => k.startsWith('nc.')).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem('nc.instance', instance);
    }
  } catch { /* storage unavailable */ }
}

export function initChrome() {
  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'toggle-nav') document.body.classList.toggle('nav-open');
    if (action === 'toggle-menu') document.getElementById('user-dropdown')?.classList.toggle('open');
    if (action === 'close-modal') event.target.closest('.modal-backdrop')?.classList.remove('open');
    if (action === 'print') window.print();
    if (action === 'back') history.length > 1 ? history.back() : (location.href = '/dashboard');
    if (!event.target.closest('.user-menu')) document.getElementById('user-dropdown')?.classList.remove('open');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) backdrop.classList.remove('open'); });
  });
}

export function openModal(id) {
  document.getElementById(id)?.classList.add('open');
}

/** Minimal WYSIWYG editor with an HTML source mode. */
export function initEditors() {
  document.querySelectorAll('[data-editor]').forEach((editor) => {
    const area = editor.querySelector('.editor-area');
    const source = editor.querySelector('.editor-source');
    const hidden = editor.querySelector('input[type="hidden"]');
    const toolbar = editor.querySelector('.editor-toolbar');
    let urlBar = null;

    function askUrl(label, onDone) {
      urlBar?.remove();
      const input = h('input', { class: 'input', type: 'url', placeholder: 'https://', style: 'height:28px;min-height:28px;width:260px;padding:2px 8px' });
      const ok = h('button', { type: 'button' }, label);
      urlBar = h('span', { class: 'flex' }, input, ok);
      ok.addEventListener('click', () => { const v = input.value.trim(); urlBar.remove(); urlBar = null; if (v) { area.focus(); onDone(v); } });
      toolbar.append(urlBar);
      input.focus();
    }

    toolbar.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-cmd]');
      if (!button) return;
      const cmd = button.dataset.cmd;
      if (cmd === 'source') {
        const toSource = !editor.classList.contains('source-mode');
        // Switching back to the visual editor renders the typed HTML, so it
        // is sanitised first (the server sanitises again when saving).
        if (toSource) source.value = area.innerHTML;
        else area.replaceChildren(DOMPurify.sanitize(source.value, { RETURN_DOM_FRAGMENT: true }));
        editor.classList.toggle('source-mode', toSource);
        button.classList.toggle('on', toSource);
        return;
      }
      area.focus();
      if (cmd === 'createLink') return askUrl('Add link', (url) => document.execCommand('createLink', false, url));
      if (cmd === 'insertImage') return askUrl('Add image', (url) => document.execCommand('insertImage', false, url));
      document.execCommand(cmd, false, button.dataset.value ? `<${button.dataset.value}>` : null);
    });

    editor.closest('form')?.addEventListener('submit', () => {
      hidden.value = editor.classList.contains('source-mode') ? source.value : area.innerHTML;
    });
  });
}

/** Client-side validation for the ticket form (format of the reference). */
export function initTicketForm() {
  const form = document.getElementById('ticket-form');
  if (!form) return;
  const reference = form.querySelector('#reference');
  const hint = form.querySelector('#reference-hint');
  form.addEventListener('submit', (event) => {
    const value = reference.value.trim();
    if (value && !/^[A-Z]{2,4}-[0-9]{3,8}$/.test(value)) {
      event.preventDefault();
      hint.textContent = 'Please use a reference such as INV-88213 or IT-20431.';
      hint.style.color = '#b91c1c';
      reference.focus();
    }
  });
}
