// HTML sanitisation for rich-text features.
//
// Secure implementations use sanitize-html (a maintained allowlist sanitizer)
// with the documented RICH_TEXT_POLICY below. The vulnerable variants are the
// kinds of shortcuts real applications ship: a regex filter, a permissive
// library configuration and a home-grown denylist sanitizer.
import sanitizeHtml from 'sanitize-html';
import { parseDocument } from 'htmlparser2';
import { isVulnerable } from './labs.js';

/**
 * Documented rich-text policy (see docs/remediation.md):
 *  - allowlist of formatting tags only; anything else is removed
 *  - no event handlers, no style attribute, no class except known values
 *  - links: http, https, mailto only; images: https only
 *  - sanitize-html also encodes <, >, " and & inside attribute values
 */
export const RICH_TEXT_POLICY = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li',
    'h2', 'h3', 'h4', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'span'],
  allowedAttributes: {
    a: ['href', 'title', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
    span: ['class']
  },
  allowedClasses: { span: ['mention', 'muted'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['https'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, rel: 'noopener noreferrer nofollow' } })
  }
};

export function sanitizeRichText(html) {
  return sanitizeHtml(String(html ?? ''), RICH_TEXT_POLICY);
}

// #region lab:filter-sanitizer-config
// Project descriptions come from the WYSIWYG editor, which emits classes,
// inline styles and data attributes. To stop the editor "losing formatting",
// the attribute allowlist was switched off.
export function sanitizeProjectDescription(html) {
  if (isVulnerable('filter-sanitizer-config')) {
    // VULNERABLE: `allowedAttributes: false` means *every* attribute is kept,
    // including event handlers such as onerror/onload.
    return sanitizeHtml(String(html ?? ''), {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'span', 'u', 's']),
      allowedAttributes: false
    });
  }
  // SECURE: explicit, documented allowlist for tags, attributes and schemes.
  return sanitizeRichText(html);
}
// #endregion lab:filter-sanitizer-config

// #region lab:filter-announcement-regex
// Team announcements: a lightweight regex filter written to "strip scripts".
export function filterAnnouncementHtml(html) {
  if (isVulnerable('filter-announcement-regex')) {
    // VULNERABLE: regexes do not parse HTML the way a browser does.
    return String(html ?? '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')           // remove <script> blocks
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')  // remove event handler attributes
      .replace(/javascript\s*:/gi, '');                                // remove javascript: URLs
  }
  // SECURE: parse with a real HTML parser and apply an allowlist.
  return sanitizeRichText(html);
}
// #endregion lab:filter-announcement-regex

// #region lab:mxss-server-parser
// Project documents: an in-house sanitizer built on htmlparser2. It removes
// dangerous elements, event handlers and script URLs, then serialises the
// tree back to an HTML string that the browser parses again.
const DOC_BLOCKED_TAGS = new Set(['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
  'link', 'meta', 'base', 'form', 'input', 'button', 'textarea', 'select', 'option', 'svg', 'math', 'template',
  'portal', 'video', 'audio', 'source', 'track', 'xmp', 'plaintext', 'title']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'background', 'data', 'srcset', 'ping']);
const VOID_TAGS = new Set(['area', 'br', 'col', 'hr', 'img', 'wbr']);

function legacyClean(node) {
  for (const child of [...(node.children || [])]) {
    if (child.type === 'comment' || child.type === 'directive' || child.type === 'cdata') {
      node.children.splice(node.children.indexOf(child), 1);
      continue;
    }
    if (child.type === 'tag' || child.type === 'script' || child.type === 'style') {
      if (DOC_BLOCKED_TAGS.has(child.name)) {
        node.children.splice(node.children.indexOf(child), 1);
        continue;
      }
      for (const name of Object.keys(child.attribs)) {
        const value = child.attribs[name];
        const compact = value.replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
        if (name.startsWith('on') || name === 'style' || name === 'srcdoc' ||
            (URL_ATTRS.has(name) && /^(javascript|vbscript|data):/.test(compact))) {
          delete child.attribs[name];
        }
      }
      legacyClean(child);
    }
  }
}

function legacySerialize(node) {
  return (node.children || []).map((child) => {
    if (child.type === 'text') return child.data.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (child.type !== 'tag') return '';
    // Attribute values: escape the delimiter and ampersands, as the HTML
    // serialisation algorithm historically did.
    const attrs = Object.entries(child.attribs)
      .map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
    if (VOID_TAGS.has(child.name)) return `<${child.name}${attrs}>`;
    return `<${child.name}${attrs}>${legacySerialize(child)}</${child.name}>`;
  }).join('');
}

export function sanitizeDocumentHtml(html) {
  if (isVulnerable('mxss-server-parser')) {
    // VULNERABLE: htmlparser2 does not treat <noembed>, <noframes> or
    // <noscript> content as raw text, but browsers do. Markup the sanitizer
    // saw as a harmless attribute value becomes real elements in the browser.
    const doc = parseDocument(String(html ?? ''), { decodeEntities: true });
    legacyClean(doc);
    return legacySerialize(doc);
  }
  // SECURE: maintained allowlist sanitizer; unknown elements such as
  // <noembed> are dropped and attribute values have < and > encoded.
  return sanitizeRichText(html);
}
// #endregion lab:mxss-server-parser

/** Plain-text excerpt of stored HTML (for lists and search results). */
export function htmlToText(html) {
  return sanitizeHtml(String(html ?? ''), { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
