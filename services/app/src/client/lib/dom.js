// Small DOM helpers shared by NexaConnect page scripts.

/** Build an element safely: strings become text nodes, never markup. */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function csrfToken() {
  return document.querySelector('meta[name="csrf-token"]')?.content || '';
}

export async function api(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() } : { 'X-CSRF-Token': csrfToken() },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.status === 204 ? null : res.json();
}

function safeColor(color) {
  return /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#64748b';
}

export function avatarEl(person, cls = 'avatar-sm') {
  const el = h('span', { class: `avatar ${cls}`, title: person?.name || '' }, person?.initials || '?');
  el.style.background = safeColor(person?.color);
  return el;
}

export function avatarHtml(person, cls = 'avatar-sm') {
  return `<span class="avatar ${cls}" style="background:${safeColor(person?.color)}">${escapeHtml(person?.initials || '?')}</span>`;
}

export function emptyState(text) {
  return h('div', { class: 'empty-state small' }, text);
}
