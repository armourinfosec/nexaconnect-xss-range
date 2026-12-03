// Edge rules: the request filter that sits in front of some of the newer API endpoints, the way a web application
// firewall sits in front of a real application. It inspects a request, and either lets it through or answers with
// a generic "blocked" response that does not say which rule matched.
import crypto from 'node:crypto';

/** Markup rules for string values: a tag start, an event-handler attribute, script URLs. */
export const MARKUP_RULES = [
  { id: 'tag-start', re: /<[A-Za-z!/?]/ },
  { id: 'event-handler', re: /\bon[a-z]+\s*=/i },
  { id: 'script-url', re: /(?:javascript|vbscript|data)\s*:/i }
];

/** Script-URL rules only (fields that are URLs). */
export const URL_RULES = [{ id: 'script-url', re: /(?:javascript|vbscript|data):/i }];

/** Every string value in a JSON-like value. */
export function stringsIn(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => stringsIn(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => stringsIn(v, out));
  return out;
}

/** The first rule any of the strings matches, or null. */
export function matchRules(strings, rules = MARKUP_RULES) {
  for (const s of strings) for (const rule of rules) if (rule.re.test(s)) return rule.id;
  return null;
}

/** The generic answer of the edge: no rule name, only a reference for the support desk. */
export function edgeBlock(res) {
  const reference = `EDGE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  return res.status(403).json({ error: { code: 'request_blocked', message: 'The request was blocked by the edge rules.', reference } });
}

/**
 * The edge's own JSON reader. It reads a request body the way the edge's rule engine does: values only, and for a
 * key that appears twice in one object, the first occurrence. Returns undefined when the text is not JSON.
 */
export function edgeReadJson(text) {
  let i = 0;
  const s = String(text ?? '');
  const ws = () => { while (i < s.length && ' \t\n\r'.includes(s[i])) i++; };
  const fail = () => { throw new SyntaxError('edge: not JSON'); };
  function str() {
    if (s[i] !== '"') fail();
    let out = '';
    i++;
    while (i < s.length && s[i] !== '"') {
      if (s[i] === '\\') {
        const c = s[i + 1];
        if (c === 'u') { out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16)); i += 6; continue; }
        out += { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }[c] ?? c;
        i += 2;
        continue;
      }
      out += s[i++];
    }
    if (s[i] !== '"') fail();
    i++;
    return out;
  }
  function value() {
    ws();
    if (s[i] === '{') {
      i++;
      const obj = {};
      ws();
      if (s[i] === '}') { i++; return obj; }
      for (;;) {
        ws();
        const key = str();
        ws();
        if (s[i++] !== ':') fail();
        const v = value();
        if (!Object.prototype.hasOwnProperty.call(obj, key)) obj[key] = v; // first occurrence wins
        ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === '}') { i++; return obj; }
        fail();
      }
    }
    if (s[i] === '[') {
      i++;
      const arr = [];
      ws();
      if (s[i] === ']') { i++; return arr; }
      for (;;) {
        arr.push(value());
        ws();
        if (s[i] === ',') { i++; continue; }
        if (s[i] === ']') { i++; return arr; }
        fail();
      }
    }
    if (s[i] === '"') return str();
    const m = /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(s.slice(i));
    if (!m) fail();
    i += m[0].length;
    return JSON.parse(m[0]);
  }
  try {
    const v = value();
    ws();
    return i === s.length ? v : undefined;
  } catch {
    return undefined;
  }
}

/** True when a JSON text names the same key twice in one object (a strict reader refuses it). */
export function hasDuplicateKeys(text) {
  const s = String(text ?? '');
  const stack = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
      const raw = s.slice(i, j + 1);
      let k = j + 1;
      while (k < s.length && ' \t\n\r'.includes(s[k])) k++;
      if (s[k] === ':' && stack.length && stack[stack.length - 1] instanceof Set) {
        const key = JSON.parse(raw);
        const keys = stack[stack.length - 1];
        if (keys.has(key)) return true;
        keys.add(key);
      }
      i = j + 1;
      continue;
    }
    if (c === '{') stack.push(new Set());
    else if (c === '[') stack.push([]);
    else if (c === '}' || c === ']') stack.pop();
    i++;
  }
  return false;
}
