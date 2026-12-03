// HTML character references, decoded the way a browser decodes them in text: numeric references (decimal or hex,
// with or without the closing semicolon) and the named references the CRM exports use.
const NAMED = {
  lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', equals: '=', sol: '/', lpar: '(', rpar: ')',
  colon: ':', semi: ';', period: '.', comma: ',', excl: '!', num: '#', LT: '<', GT: '>', AMP: '&', QUOT: '"'
};

export function decodeEntities(text) {
  return String(text ?? '').replace(/&(?:#(\d+)|#[xX]([0-9A-Fa-f]+)|([A-Za-z]+));?/g, (match, dec, hex, name) => {
    if (dec || hex) {
      const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    return match.endsWith(';') && Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : match;
  });
}
