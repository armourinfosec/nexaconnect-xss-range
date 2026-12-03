# XSS fundamentals

Cross-site scripting (CWE-79) happens when an application places attacker-controlled data into a page in a
way that the browser interprets as **code** (HTML markup, script, URL scheme, style) instead of **data**.
The injected code runs with the privileges of the vulnerable origin. It can read the page, act as the signed-in
user through the same-origin APIs, change what the user sees, and read any non-HttpOnly cookies and storage.

## Classes covered by the labs

| Class | Where the data comes from | Who parses it into code | NexaConnect examples |
|---|---|---|---|
| **Reflected** | The current request (query string, path, form) | Server response → browser HTML parser | search heading, project filter, 404 message, report builder, `/go` |
| **Stored** | Persisted data shown to other users later | Server response or client renderer | comments, tickets, bios, announcements, reviews |
| **DOM-based** | Client-side sources: `location.*`, `document.referrer`, `postMessage`, storage, API responses | Page JavaScript writes to a sink | Files router (`location.hash` → `innerHTML`), help history (`localStorage` → `insertAdjacentHTML`) |
| **Second-order** | Data stored safely, reused later by a different operation | The later operation's output | job title → admin report; file name → activity feed |
| **Mutation (mXSS)** | Markup that a sanitizer judged safe | The browser, after the markup is re-parsed and changes shape | htmlparser2 vs Chromium (`<noembed>`); DOMParser vs live `innerHTML` (`<noscript>`); `<style>` kept by a sanitiser, then placed inside an SVG timeline; entity-encoded text written back without encoding in a report |
| **Context-specific** | Any of the above | The parser of the context the data lands in: a JavaScript string or template literal, an HTML comment, an event-handler attribute, an SVG document | message composer prefill (template literal), ticket search (comment), shared SVG file, expense approval and client error pages (inline scripts) |
| **Filter and sanitizer bypass** | Any of the above, behind a filter | The page, after the payload was shaped to pass the filter | announcement regex, website scheme check, double decoding, sanitizer configuration; edge rules beaten by UTF-16, GraphQL string escapes or duplicate JSON keys |
| **Framework-specific** | Data handed to a framework's escape hatch | React (`dangerouslySetInnerHTML`, SSR state, URLs) or a client-side template engine | Markdown messages, team overview template, handbook and partner reply templates, the spotlight widget |

Reflected and stored describe **where the payload lives**; DOM-based describes **where the dangerous
interpretation happens** (in client code). A stored value rendered by client code with `innerHTML`, as in the
notification center lab, is both stored and DOM-based.

The REST, SOAP and GraphQL **API labs** are not a class of their own: the API is how the payload gets in (or how
the page fetches it), and each API lab names its **technique**, one of the classes above. The Insane labs chain
two of them.

## Sources and sinks

A **source** is where untrusted data enters; a **sink** is an API or template construct that turns a string
into code. Every lab manifest records its source-to-sink data flow.

| Sink | Interprets the string as | Notes |
|---|---|---|
| `element.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `Range.createContextualFragment` | HTML | `<script>` inserted with `innerHTML` does **not** run; event handlers (`onerror`, `onload`, `onfocus`, `ontoggle`, …) do |
| `eval`, `new Function`, `setTimeout(string)`, `setInterval(string)` | JavaScript | |
| `location = …`, `location.assign()`, `window.open()`, `a.href`, `iframe.src`, `form.action` | URL (and `javascript:` executes) | |
| `element.setAttribute('on…', …)`, `style` strings, `srcdoc` | handler / CSS / HTML | |
| React `dangerouslySetInnerHTML` | HTML | the explicit opt-out from React's escaping |
| Server templates: EJS `<%- %>`, Handlebars `{{{ }}}`, Jinja `|safe` | HTML | unescaped output |

## Output contexts

The same data needs **different encoding depending on where it lands**. Payloads differ by context too.

| Context | Example | What breaks out | Correct defence |
|---|---|---|---|
| HTML element content | `<h1>Results for …</h1>` | `<` starts a tag | HTML-encode `& < > " '` |
| Quoted attribute | `<input value="…">` | the quote character | HTML-encode including quotes; always quote attributes |
| Unquoted attribute | `<div title=…>` | whitespace, `>` | don't do this; quote attributes |
| URL attribute | `<a href="…">` | the **scheme** (`javascript:`) | parse with `new URL()`, allowlist `http:`/`https:`, then attribute-encode |
| JavaScript string | `var t = '…'` | the quote, a backslash, `</script>` | serialise data as JSON with `<`, `>`, `&`, U+2028/2029 escaped |
| Template literal | `` `…` `` | backtick, and `${` | as above; never build JS source |
| JavaScript inside an HTML attribute | `onclick="f('…')"` | HTML-decoding happens **first**, then JS parsing | avoid inline handlers; use `data-*` + `addEventListener` |
| `<style>` / CSS value | `--accent: #…` | `</style>`, `;`, `}` | allowlist values; use CSSOM |
| HTML comment | `<!-- … -->` | `-->` and `--!>` | don't reflect into comments |
| SVG / XML document | uploaded `.svg` | the document is active content | serve as attachment, sandbox CSP or separate origin |
| CDATA section in an XML answer | `<Name><![CDATA[…]]></Name>` rendered as `text/xml` | `]]>`, then XHTML-namespaced elements | XML-escape character data; don't let the browser render API answers |
| Client-side template | `{{ … }}` | expression syntax (HTML encoding is irrelevant) | don't compile templates over user content |

## Why input validation alone is not enough

Validation answers "is this value acceptable?" and runs once, at input. XSS depends on **how and where the value
is used**, which can change long after it was validated. The labs show this several times:

* **dom-profile-banner** — the banner URL passes `new URL()` and the `https:` check, yet carries `"><img …>`.
* **reflected-redirect-url** — rejecting `< > " '` does nothing against `javascript:alert(1)`.
* **filter-double-decode** — validation runs before a second decode.
* **stored-ticket-agent-console** — validation exists only in the browser.
* **second-order-admin-report** — the value was fine everywhere it was shown, until a new feature used it.
* **soap-helpdesk-utf16** — the edge rules read the request as bytes; the service decoded it as UTF-16.
* **graphql-ins-introspection-import** — the check ran before Unicode normalisation turned `＜` into `<`.
* **graphql-nested-skills-export** — the check stopped two levels deep; the value sat on the third.
* **rest-release-notes-duplicate-keys** — the edge rules read the first of two `notes` keys, the API the last.

Use validation to enforce business rules and reduce attack surface, and **always** encode or sanitise at the
point of output for the specific context. See [remediation.md](remediation.md).

## The execution marker

Labs use `alert()` as a harmless, observable proof of execution. The validator records the dialog through
Chromium's DevTools protocol (Playwright's `dialog` event), dismisses it, and checks that it happened on the
NexaConnect origin and on the lab's route. Real attacks would not show a dialog. They would make silent
requests with the victim's session, so absence of a visible effect never means absence of impact.

Insane labs complete the same way, but their objective is a secret: the dialog must show the victim's anti-forgery
token (the `csrf-token` of that signed-in page), which a real attacker could use to act as the victim.
