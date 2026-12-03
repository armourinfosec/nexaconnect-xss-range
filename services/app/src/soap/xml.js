// A small XML tree for the SOAP services, built from saxes events (namespace-aware).
//
// Security: a document with a DOCTYPE is refused outright, so there are no DTDs, no entity declarations and no
// external entities. Only the five predefined entities and character references (&#x27; &#39;) are understood;
// any other entity reference is a parse error. CDATA sections are kept as their own node type.
import { SaxesParser } from 'saxes';

export class XmlError extends Error {}

export const NS = {
  soap11: 'http://schemas.xmlsoap.org/soap/envelope/',
  soap12: 'http://www.w3.org/2003/05/soap-envelope',
  wsse: 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd',
  xhtml: 'http://www.w3.org/1999/xhtml',
  xmlns: 'http://www.w3.org/2000/xmlns/'
};

/**
 * Parse a document and return its root element: { type, name, local, uri, attributes, children }. Comments are
 * dropped unless `comments` is set (DocumentExchange keeps them for exported minutes).
 */
export function parseXml(text, { comments = false } = {}) {
  const parser = new SaxesParser({ xmlns: true });
  const top = { children: [] };
  const stack = [top];
  parser.on('doctype', () => { throw new XmlError('DTDs are not allowed in requests to this service.'); });
  parser.on('opentag', (tag) => {
    const element = {
      type: 'element', name: tag.name, local: tag.local, uri: tag.uri || '', prefix: tag.prefix || '',
      attributes: Object.values(tag.attributes).map((a) => ({ name: a.name, local: a.local, uri: a.uri || '', value: a.value })),
      children: []
    };
    stack.at(-1).children.push(element);
    stack.push(element);
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.on('text', (value) => { stack.at(-1).children.push({ type: 'text', value }); });
  parser.on('cdata', (value) => { stack.at(-1).children.push({ type: 'cdata', value }); });
  if (comments) parser.on('comment', (value) => { stack.at(-1).children.push({ type: 'comment', value }); });
  parser.on('error', (err) => { throw new XmlError(err.message); });
  try {
    parser.write(String(text)).close();
  } catch (err) {
    throw err instanceof XmlError ? err : new XmlError(err.message);
  }
  const root = top.children.find((n) => n.type === 'element');
  if (!root) throw new XmlError('The request has no XML document.');
  return root;
}

export const elements = (node) => (node?.children || []).filter((n) => n.type === 'element');

/** First child element with this local name (any namespace unless `uri` is given). */
export function child(node, local, uri) {
  return elements(node).find((n) => n.local === local && (uri === undefined || n.uri === uri)) || null;
}

export const childrenNamed = (node, local) => elements(node).filter((n) => n.local === local);

/** The element's character data: text and CDATA, in document order, without descendants. */
export function textOf(node) {
  return (node?.children || []).filter((n) => n.type === 'text' || n.type === 'cdata').map((n) => n.value).join('');
}

export function attr(node, local) {
  return node?.attributes.find((a) => a.local === local && a.uri !== NS.xmlns)?.value;
}

/** Escape text for XML element content and attribute values. */
export function xmlEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
}

/** <Name>value</Name>, or nothing for null/undefined. */
export function el(name, value) {
  if (value === null || value === undefined) return '';
  return `<${name}>${xmlEscape(value)}</${name}>`;
}
