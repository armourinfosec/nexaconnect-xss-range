# Remediation

Every lab ships its secure implementation next to the vulnerable one (see the `#region lab:<id>` blocks in
`services/app/src`, shown in the dashboard). This page explains the patterns they use.

## 1. Encode for the output context

Encode at the moment data is written into a specific context, not at input time.

| Context | Secure implementation in NexaConnect |
|---|---|
| HTML text / quoted attribute | `escapeHtml()` in `src/lib/html.js` (`& < > " '`), or EJS `<%= %>` |
| Data for inline scripts | `jsonForScript()` — `JSON.stringify`, then `<`, `>`, `&` and the line separators U+2028 and U+2029 written as `\u` escapes |
| URLs | `safeUrl()` — `new URL()` + scheme allowlist, then attribute-encode |
| CSS values | strict allowlist (`^[0-9a-f]{3}([0-9a-f]{3})?$`), or CSSOM `element.style` |
| HTML comments | do not reflect; if you must, HTML-encode (no `>` → no `-->`) |

```js
// reflected-search (secure branch)
headingHtml = `${total} results for “${escapeHtml(term)}”`;

// reflected-report-js-string (secure branch)
return `var reportRequest = ${jsonForScript(config)};`;
```

Prefer keeping markup in templates and letting the template engine escape (`<%= %>`, JSX `{value}`) over
building HTML strings in code. Most of the vulnerable branches exist because someone built HTML in JavaScript.

## 2. Use safe DOM APIs on the client

Build elements and assign text instead of parsing strings:

```js
// stored-team-member-cards (secure branch)
grid.append(h('article', { class: 'member-card' },
  h('a', { href: `/people/${encodeURIComponent(m.handle)}` }, m.name),
  h('p', { class: 'bio' }, m.bio)));          // text node, never markup
```

| Instead of | Use |
|---|---|
| `el.innerHTML = s`, `insertAdjacentHTML`, `outerHTML` | `el.textContent = s`, `createElement` + `append`, `replaceChildren` |
| `new Function(expr)`, `eval`, `setTimeout(string)` | a parser for the small language you support (see `safeArithmetic()` in *dom-report-metric-eval*) |
| `location.assign(userUrl)` | validate with `new URL()` and allowlist `http:`/`https:` first |
| `el.setAttribute('style', s)` | `el.style.setProperty()` / `el.style.backgroundImage = …` |
| template engines that evaluate expressions over user content | property-path lookups only, and bind only opt-in elements (*framework-client-template*) |

## 3. Sanitize rich text with a maintained sanitizer and a documented policy

When users are allowed to submit HTML, sanitise it with a maintained allowlist sanitizer. Never use regexes or
home-grown denylists.

**Server side — sanitize-html (`src/lib/sanitizers.js`, `RICH_TEXT_POLICY`):**

```js
export const RICH_TEXT_POLICY = {
  allowedTags: ['p','br','strong','b','em','i','u','s','code','pre','blockquote','ul','ol','li',
                'h2','h3','h4','a','img','table','thead','tbody','tr','th','td','hr','span'],
  allowedAttributes: { a: ['href','title','rel'], img: ['src','alt','width','height'],
                       td: ['colspan','rowspan'], th: ['colspan','rowspan'], span: ['class'] },
  allowedClasses: { span: ['mention','muted'] },
  allowedSchemes: ['http','https','mailto'],
  allowedSchemesByTag: { img: ['https'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: { a: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, rel: 'noopener noreferrer nofollow' } }) }
};
```

Rules for the configuration:

* Allowlist **tags**, then **attributes per tag**, then **URL schemes**. Never set `allowedAttributes: false`
  (it allows every attribute, including `onerror` — lab *filter-sanitizer-config*).
* Don't allow `style`, `class` with arbitrary values, `srcdoc`, `form`/`input`, `svg`/`math`, or raw-text
  elements (`noscript`, `noembed`, `xmp`, `iframe`).
* Sanitize **on output or on save, but consistently**, and store the sanitized result alongside the original if
  you need to change policy later.

**Client side — DOMPurify (`src/client/pages/discussion.js`):**

```js
container.replaceChildren(DOMPurify.sanitize(dirty, {
  ALLOWED_TAGS: ['p','br','strong','b','em','i','u','s','code','pre','blockquote','ul','ol','li','h2','h3','h4','a','img','hr','span'],
  ALLOWED_ATTR: ['href','title','src','alt','width','height'],
  ALLOW_DATA_ATTR: false,
  RETURN_DOM_FRAGMENT: true          // no serialise → re-parse step, so no mutation
}));
```

Markdown renderers such as *marked* do not sanitize. Sanitize their output (*framework-react-markdown*) or
render Markdown to elements.

### Avoiding mutation XSS

* Sanitize with a parser that behaves like the browser that renders the result. DOMPurify uses the browser's own
  parser; server-side, use a spec-compliant parser and an allowlist that drops raw-text elements.
* Don't serialise a sanitised DOM back to a string and parse it again in a different context. Insert the nodes
  you checked (`RETURN_DOM_FRAGMENT`, or the HTML Sanitizer API's `Element.setHTML()` where available).
* Encode `<` and `>` in serialised attribute values (sanitize-html does; recent Chromium does too).

## 4. Treat every renderer and every later use as a new output

Stored and second-order labs are fixed where the data is **output**, not where it was input:

* *second-order-admin-report*: the report generator encodes each value as it builds the HTML. Better still,
  store report rows as data and render with an auto-escaping template.
* *second-order-activity-feed*: encode file names when building the summary, or store structured events and
  render them with `textContent`.
* *dom-notification-center*: data from your own JSON API is still untrusted in the browser.

## 5. Server-side rendering and hydration

Serialise state for hydration with an HTML-safe encoder (`jsonForScript`, or a library such as
`serialize-javascript`), or emit `<script type="application/json">` with `<` escaped and read it with
`JSON.parse(el.textContent)`. React's escaping protects what React renders, not the strings you put into
`<script>` (*framework-ssr-state*).

## 6. Validation still matters, but as a second line

Validate formats on the **server** (*stored-ticket-agent-console* adds `^[A-Z]{2,4}-[0-9]{3,8}$` server-side),
decode exactly once before validating (*filter-double-decode*), and use parsers rather than prefix checks for
URLs (*filter-website-scheme*). Then encode anyway. See
[xss-fundamentals.md](xss-fundamentals.md#why-input-validation-alone-is-not-enough).

## 7. Uploaded active content

Serve user files so they can never run script on the application origin:

```http
Content-Disposition: attachment; filename="logo.svg"
Content-Security-Policy: sandbox; default-src 'none'
X-Content-Type-Options: nosniff
```

Ideally serve them from a separate "user content" origin (*context-svg-document*).

## 8. APIs: check what the code will use, after the last decoding

The API labs put a filter, a validator or an edge rule in front of the code that stores the value, and the two read
the request differently. The secure branches make them read the same thing:

* **Decode once, then check the decoded value.** The body in the charset the `Content-Type` declares
  (*soap-helpdesk-utf16*), HTML entities in an import (*rest-contacts-import-entities*), quoted-printable vCard
  values (*soap-ins-vcard-import*), SOAP-encoding references (*soap-reporting-multiref*), GraphQL string escapes
  (*graphql-string-escape-edge*), Unicode normalisation (*graphql-ins-introspection-import*: NFKC first, then the
  check).
* **Refuse input that two parsers can read differently.** A JSON body that names a key twice is refused before the
  edge rules run (*rest-release-notes-duplicate-keys*); a URL is parsed like the browser parses it and kept as
  parsed (*rest-bookmark-scheme-tab*).
* **Check every field, however deep it sits.** Every HTML value of every input type (*graphql-spotlight-nested-html*),
  every string of a nested argument (*graphql-nested-skills-export*), the label of a rich column header
  (*rest-ins-shared-view*), every agenda wherever it came from (*soap-agenda-mtom*).
* **Allowlist, don't denylist.** A shout-out is accepted only if the sanitiser leaves it unchanged
  (*graphql-lint-alias-oracle*): a list of refused event handlers is never complete.
* **Pass values as values.** GraphQL variables instead of text pasted into a query (*graphql-ins-draft-preview-link*);
  `jsonForScript` instead of hand-escaped strings or template literals in inline scripts (*soap-ins-expense-approval*,
  *graphql-ins-client-error-console*); dotted paths looked up as data instead of compiled templates
  (*rest-ins-team-handbook-template*, *soap-ins-partner-reply-template*).
* **Keep sanitised HTML in the form the sanitiser produced.** Serialise with entity encoding and sanitise again
  after the last transformation (*graphql-ins-recognition-report*); don't let a policy keep elements that a later
  parse turns into markup (*rest-ins-postmortem-svg*, *soap-ins-minutes-noscript*).

And still encode at output: every one of these pages also encodes or sanitises the value it prints.

## Content-Security-Policy and Trusted Types

NexaConnect intentionally sends no global CSP, so the code fixes can be judged on their own. Two responses send
their own policy in both builds: the public status page (`/status`, `script-src 'self'`; *rest-status-csp-callback*
gets past it through a same-origin script) and file downloads (`sandbox; default-src 'none'`). In production, add
defence in depth:

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-{random}' 'strict-dynamic';
  object-src 'none'; base-uri 'none'; frame-ancestors 'self'; require-trusted-types-for 'script'
```

* A **nonce-based CSP without `'unsafe-inline'`** blocks injected inline handlers and `javascript:` URLs, and
  would have stopped most labs here. It does not fix the bug: script gadgets, injection into nonced scripts
  (*reflected-report-js-string*, *context-template-literal*) and `new Function` with `'unsafe-eval'` remain
  dangerous.
* **`script-src 'self'` is only as strong as the scripts the origin serves.** A same-origin endpoint that returns
  script built from a parameter (a JSONP callback) runs under it (*rest-status-csp-callback*).
* **Trusted Types** (`require-trusted-types-for 'script'`) makes `innerHTML`, `outerHTML`,
  `insertAdjacentHTML`, `eval`/`new Function` and `location = 'javascript:…'` reject plain strings, which turns
  most DOM XSS sinks into errors. Pair it with a DOMPurify policy for the few places that need HTML.
* The XSS Academy dashboard uses a strict CSP (`script-src 'self'`, no inline script or style).

Remediation checklist: encode per context → safe DOM APIs → sanitizer with an explicit allowlist for rich text →
no string-to-code sinks → server-side validation → CSP + Trusted Types → HttpOnly/SameSite cookies → regression
tests that run real exploits in a real browser (as `./nexaconnect test` does).
