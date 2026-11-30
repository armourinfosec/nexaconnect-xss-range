// Discussion thread: replies are stored as editor HTML and sanitised in the
// browser before they are displayed.
import DOMPurify from 'dompurify';
import { api, avatarEl, h } from '../lib/dom.js';

// #region lab:mxss-client-reparse
const REMOVE_ELEMENTS = 'script, style, iframe, object, embed, link, meta, base, form, svg, math, template';

// In-house sanitizer: parse in an inert document, remove dangerous elements
// and attributes, then hand back an HTML string.
function cleanPostHtml(dirty) {
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${dirty}`, 'text/html');
  doc.body.querySelectorAll(REMOVE_ELEMENTS).forEach((node) => node.remove());
  for (const el of doc.body.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcdoc' || /^(javascript|vbscript|data):/.test(value)) {
        el.removeAttribute(attr.name);
      }
    }
  }
  return doc.body.innerHTML;
}

const POST_POLICY = {
  ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'a', 'img', 'hr', 'span'],
  ALLOWED_ATTR: ['href', 'title', 'src', 'alt', 'width', 'height'],
  ALLOW_DATA_ATTR: false
};

function renderPostBody(container, dirty) {
  if (LAB.mxssClientReparse) {
    // VULNERABLE: the inert DOMParser document is parsed with scripting
    // disabled, but innerHTML on the live page parses with scripting enabled.
    // Serialising and re-parsing lets the markup change meaning (mutation XSS).
    container.innerHTML = cleanPostHtml(dirty);
    return;
  }
  // SECURE: a maintained sanitizer (DOMPurify) with an explicit allowlist,
  // returning DOM nodes so the result is never serialised and re-parsed.
  container.replaceChildren(DOMPurify.sanitize(dirty, { ...POST_POLICY, RETURN_DOM_FRAGMENT: true }));
}
// #endregion lab:mxss-client-reparse

export async function initDiscussion() {
  const list = document.getElementById('post-list');
  if (!list) return;
  const highlight = (list.dataset.highlight || '').toLowerCase();
  try {
    const posts = await api(`/api/discussions/${encodeURIComponent(list.dataset.thread)}/posts`);
    list.textContent = '';
    posts.forEach((post, index) => {
      const body = h('div', { class: 'prose comment-body' });
      renderPostBody(body, post.html);
      const matches = highlight && body.textContent.toLowerCase().includes(highlight);
      list.append(h('article', { class: 'post', id: index === posts.length - 1 ? 'latest' : `post-${post.id}`, style: matches ? 'background:#fffbeb' : null },
        avatarEl(post.author, ''),
        h('div', { class: 'grow' },
          h('div', { class: 'comment-head' }, h('a', { href: `/people/${encodeURIComponent(post.author.handle)}` }, h('strong', {}, post.author.name)),
            h('span', { class: 'small muted' }, `${post.author.title} · ${post.when}`), index === 0 ? h('span', { class: 'badge badge-gray' }, 'Original post') : null),
          body)));
    });
  } catch {
    list.replaceChildren(h('div', { class: 'empty-state small' }, 'Could not load replies.'));
  }
}
