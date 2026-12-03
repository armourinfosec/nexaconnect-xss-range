// API console: sends one request to a NexaConnect API from the signed-in browser and shows the raw answer.
import { csrfToken } from '../lib/dom.js';

function parseHeaders(text) {
  const headers = new Headers();
  for (const line of text.split(/\r?\n/)) {
    const cut = line.indexOf(':');
    if (cut <= 0) continue;
    try { headers.append(line.slice(0, cut).trim(), line.slice(cut + 1).trim()); } catch { /* skip invalid header lines */ }
  }
  return headers;
}

// A body is sent as UTF-8, or as UTF-16 (little-endian, with a byte order mark) when the Content-Type names that charset.
function encodeBody(text, headers) {
  if (!/;\s*charset\s*=\s*"?utf-16(?:le)?"?\s*(?:;|$)/i.test(headers.get('Content-Type') || '')) return text;
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    bytes[2 + i * 2] = unit & 0xff;
    bytes[3 + i * 2] = unit >> 8;
  }
  return bytes;
}

export function initConsole() {
  const form = document.getElementById('console-form');
  const method = document.getElementById('console-method');
  const url = document.getElementById('console-url');
  const headersInput = document.getElementById('console-headers');
  const body = document.getElementById('console-body');
  const status = document.getElementById('console-status');
  const output = document.getElementById('console-response');
  let sent = 0;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    output.removeAttribute('data-done');
    let target;
    try { target = new URL(url.value.trim(), location.origin); } catch { target = null; }
    if (!target || target.origin !== location.origin) {
      status.textContent = 'Error';
      output.textContent = 'The console only calls NexaConnect APIs on this address. Use a path such as /api/v2/me.';
      output.dataset.done = String(++sent);
      return;
    }
    const headers = parseHeaders(headersInput.value);
    if (!headers.has('X-CSRF-Token')) headers.set('X-CSRF-Token', csrfToken());
    const verb = method.value;
    status.textContent = 'Sending…';
    try {
      const res = await fetch(target.pathname + target.search, {
        method: verb, headers, credentials: 'same-origin', body: verb === 'GET' || verb === 'HEAD' ? undefined : encodeBody(body.value, headers)
      });
      const text = await res.text();
      status.textContent = `${res.status} ${res.statusText}`;
      const shown = [...res.headers].filter(([name]) => !name.startsWith('x-training')).map(([name, value]) => `${name}: ${value}`).join('\n');
      output.textContent = `HTTP ${res.status} ${res.statusText}\n${shown}\n\n${text}`;
    } catch (err) {
      status.textContent = 'Error';
      output.textContent = `The request failed: ${err.message}`;
    }
    output.dataset.done = String(++sent);
  });
}
