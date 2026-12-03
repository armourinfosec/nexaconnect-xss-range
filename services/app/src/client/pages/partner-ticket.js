// Partner ticket: fills the placeholders ({{ ticket.number }} …) in the partner agents' signatures.

// Names a signature placeholder may not use, so that a placeholder can only read the ticket.
const BLOCKED = /\b(?:constructor|Function|eval|this|window|document|globalThis|self|top|parent|frames|opener|alert|prompt|confirm|setTimeout|setInterval|Reflect|Object|prototype|__proto__)\b|[[\]`\\]/;

// #region lab:soap-ins-partner-reply-template
function fill(expr, scope, placeholder) {
  if (LAB.soapInsPartnerReplyTemplate) {
    // VULNERABLE: a placeholder is compiled as an expression over the ticket scope. A Proxy hides every global, and
    // the names that reach code another way are refused: "an expression can only read the ticket". Syntax that
    // loads code without naming anything is not a name.
    if (BLOCKED.test(expr)) return placeholder;
    const sandbox = new Proxy(scope, { has: () => true, get: (target, key) => (key === Symbol.unscopables ? undefined : target[key]) });
    try {
      return String(new Function('scope', `with (scope) { return (${expr}); }`)(sandbox) ?? '');
    } catch {
      return placeholder;
    }
  }
  // SECURE: a placeholder is a dotted path into the ticket scope, looked up as data; nothing is compiled.
  if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(expr)) return placeholder;
  const value = expr.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), scope);
  return value === undefined || value === null || typeof value === 'object' ? placeholder : String(value);
}
// #endregion lab:soap-ins-partner-reply-template

export function initPartnerTicket() {
  const scope = JSON.parse(document.getElementById('partner-ticket-scope').textContent);
  for (const root of document.querySelectorAll('[data-template]')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.nodeValue.includes('{{')) continue;
      node.nodeValue = node.nodeValue.replace(/\{\{\s*([\s\S]+?)\s*\}\}/g, (placeholder, expr) => fill(expr, scope, placeholder));
    }
  }
}
