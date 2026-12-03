// Team handbook: fills the {{ … }} placeholders of the published handbook with the team's numbers.

// #region lab:rest-ins-team-handbook-template
function evaluate(expr, scope, placeholder) {
  if (LAB.restInsTeamHandbookTemplate) {
    // VULNERABLE: placeholders are compiled as expressions over the team scope. A Proxy answers every name, so
    // window, document and the other globals read as undefined inside an expression: "the scope is the sandbox".
    const sandbox = new Proxy(scope, { has: () => true, get: (target, key) => (key === Symbol.unscopables ? undefined : target[key]) });
    try {
      return String(new Function('scope', `with (scope) { return (${expr}); }`)(sandbox) ?? '');
    } catch {
      return '';
    }
  }
  // SECURE: a placeholder is a dotted path into the team scope, looked up as data; nothing is compiled.
  if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(expr)) return placeholder;
  const value = expr.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), scope);
  return value === undefined || value === null || typeof value === 'object' ? '' : String(value);
}
// #endregion lab:rest-ins-team-handbook-template

export function initHandbook() {
  const root = document.querySelector('[data-handbook]');
  const scope = JSON.parse(document.getElementById('handbook-scope').textContent);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (!node.nodeValue.includes('{{')) continue;
    node.nodeValue = node.nodeValue.replace(/\{\{\s*([\s\S]+?)\s*\}\}/g, (placeholder, expr) => evaluate(expr, scope, placeholder));
  }
}
