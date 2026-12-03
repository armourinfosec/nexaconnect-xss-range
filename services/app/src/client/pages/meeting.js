// Meeting page: draws the minutes attached to the meeting (GET /api/v2/meetings/:id).
import DOMPurify from 'dompurify';
import { api } from '../lib/dom.js';

const MINUTES_TAGS = new Set(['P', 'BR', 'H3', 'H4', 'UL', 'OL', 'LI', 'STRONG', 'EM', 'B', 'I', 'U', 'BLOCKQUOTE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'NOSCRIPT']);

// #region lab:soap-ins-minutes-noscript
function cleanMinutes(html) {
  if (LAB.soapInsMinutesNoscript) {
    // VULNERABLE: the minutes are cleaned in a separate document from DOMParser: elements outside the allowlist are
    // unwrapped, attributes removed, comments kept; the clean tree is then serialised and parsed again by innerHTML.
    // A DOMParser document runs no scripts, so <noscript> content is markup there, but raw text in the page.
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const clean = (node) => {
      for (const child of [...node.childNodes]) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          clean(child);
          if (!MINUTES_TAGS.has(child.tagName)) child.replaceWith(...child.childNodes);
          else for (const name of child.getAttributeNames()) child.removeAttribute(name);
        } else if (child.nodeType !== Node.TEXT_NODE && child.nodeType !== Node.COMMENT_NODE) {
          child.remove();
        }
      }
    };
    clean(doc.body);
    return doc.body.innerHTML;
  }
  // SECURE: DOMPurify sanitises for the document the markup is inserted into (no noscript, no comments).
  return DOMPurify.sanitize(html, { ALLOWED_TAGS: [...MINUTES_TAGS].filter((t) => t !== 'NOSCRIPT').map((t) => t.toLowerCase()), ALLOWED_ATTR: [] });
}
// #endregion lab:soap-ins-minutes-noscript

export async function initMeeting() {
  const target = document.getElementById('meeting-minutes');
  try {
    const { data } = await api(`/api/v2/meetings/${encodeURIComponent(target.dataset.meeting)}`);
    if (!data.minutes) {
      target.innerHTML = '<p class="muted">No minutes yet.</p>';
      return;
    }
    target.innerHTML = cleanMinutes(data.minutes.html);
  } catch {
    target.innerHTML = '<p class="muted">The minutes could not be loaded.</p>';
  }
}
