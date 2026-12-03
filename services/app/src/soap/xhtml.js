// Event descriptions arrive as XHTML inside the SOAP request (CalendarSync PublishEvent/Event/Description) and are
// stored as HTML for the calendar page.
import { escapeHtml, safeUrl } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { NS } from './xml.js';

const ALLOWED = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'a', 'span', 'h3', 'h4', 'blockquote', 'code']);
const VOID = new Set(['br', 'img', 'hr', 'input', 'link', 'meta', 'source', 'wbr', 'area', 'col', 'embed']);

const attributeList = (node) => node.attributes.filter((a) => a.uri !== NS.xmlns && a.name !== 'xmlns' && !a.name.startsWith('xmlns:'));

// #region lab:soap-namespace-confusion
// The filter walks the XML tree. XHTML elements are checked against an allowlist; the room panels also send their
// own extension elements in other namespaces.
export function descriptionToHtml(descriptionNode) {
  const vulnerable = isVulnerable('soap-namespace-confusion');
  const walk = (nodes) => nodes.map((node) => {
    if (node.type === 'text' || node.type === 'cdata') return escapeHtml(node.value);
    if (node.type !== 'element') return '';
    if (node.uri === NS.xhtml) {
      if (!ALLOWED.has(node.local)) return walk(node.children);
      if (node.local === 'br') return '<br>';
      const href = node.local === 'a' ? safeUrl(attributeList(node).find((a) => a.local === 'href')?.value, { allowRelative: false }) : null;
      return `<${node.local}${href ? ` href="${escapeHtml(href)}" rel="noopener noreferrer nofollow"` : ''}>${walk(node.children)}</${node.local}>`;
    }
    if (vulnerable) {
      // VULNERABLE: elements outside the XHTML namespace are "room panel extensions" and are copied through
      // unchecked, attributes included. Serialised as HTML they lose their namespace: <img xmlns="urn:…" onerror="…">
      // is just an <img onerror> to the browser.
      const attrs = attributeList(node).map((a) => ` ${a.local}="${escapeHtml(a.value)}"`).join('');
      return VOID.has(node.local) ? `<${node.local}${attrs}>` : `<${node.local}${attrs}>${walk(node.children)}</${node.local}>`;
    }
    // SECURE: an element in any other namespace is dropped (its text is kept), and the HTML that comes out is
    // sanitised once more with the rich-text policy, so the result is safe whatever the XML looked like.
    return walk(node.children);
  }).join('');
  const html = walk(descriptionNode.children).trim().slice(0, 8000);
  return vulnerable ? html : sanitizeRichText(html);
}
// #endregion lab:soap-namespace-confusion
