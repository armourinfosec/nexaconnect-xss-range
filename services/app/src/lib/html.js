// Context-aware output encoding helpers used by the secure implementations.

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const LINE_SEPARATOR = new RegExp(String.fromCharCode(0x2028), 'g');
const PARAGRAPH_SEPARATOR = new RegExp(String.fromCharCode(0x2029), 'g');

/** Encode for HTML element content and quoted attribute values. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/**
 * Serialise data for embedding inside an inline <script> element.
 * JSON alone is not enough: "</script>" or "<!--" inside a string would be
 * interpreted by the HTML parser before JavaScript ever sees it.
 */
export function jsonForScript(value) {
  return JSON.stringify(value ?? null)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(LINE_SEPARATOR, '\\u2028')
    .replace(PARAGRAPH_SEPARATOR, '\\u2029');
}

/**
 * Parse a user supplied URL and allow only safe schemes. Returns the
 * normalised URL string or null. Relative URLs are resolved against the app
 * origin and returned as path + query + hash.
 */
export function safeUrl(input, { allowRelative = true, schemes = ['http:', 'https:', 'mailto:'] } = {}) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  let url;
  try {
    url = new URL(raw, 'http://nexaconnect.invalid');
  } catch {
    return null;
  }
  if (url.origin === 'http://nexaconnect.invalid') {
    if (!allowRelative || !raw.startsWith('/') || raw.startsWith('//')) return null;
    return url.pathname + url.search + url.hash;
  }
  return schemes.includes(url.protocol) ? url.href : null;
}

/** First value of a query/body parameter as a string. */
export function str(value, fallback = '') {
  if (Array.isArray(value)) value = value[0];
  if (value === undefined || value === null) return fallback;
  return String(value);
}

export function truncate(text, length) {
  const s = String(text ?? '');
  return s.length > length ? s.slice(0, length - 1) + '…' : s;
}
