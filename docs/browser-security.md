# Browser behaviour and security features

Several labs depend on precise browser behaviour. Everything below was verified against the Chromium build used
by the validator (Playwright 1.65 image; the local development runs used Chrome for Testing 158). Other browsers
may differ, especially for mutation XSS.

## HTML parsing facts the labs rely on

* **Raw-text elements.** The contents of `<script>`, `<style>`, `<xmp>`, `<iframe>`, `<noembed>`, `<noframes>`
  and `<noscript>` (only when scripting is enabled) are not parsed as markup. They end at the first matching end
  tag, even if that end tag is inside what looks like a string or attribute (labs *reflected-report-css*,
  *framework-ssr-state*, *mxss-server-parser*).
* **Script blocks end before JavaScript parses them.** `JSON.stringify` output containing `</script>` ends the
  element early (*framework-ssr-state*).
* **Attribute separators.** After a tag name, `/` acts like whitespace before an attribute: `<svg/onload=…>`
  (*filter-announcement-regex*). Unquoted attribute values continue until whitespace or `>`, so
  `<img src=x/onerror=…>` does **not** work.
* **Attribute decoding precedes JavaScript.** In `onclick="f('&#39;)…')"` the character reference becomes a
  quote before the handler is compiled (*context-nested-onclick*).
* **Comments** end at `-->` or `--!>` (*context-html-comment*).
* **`innerHTML` never executes `<script>`.** Event handlers on inserted elements do run (`<img onerror>`,
  `<svg onload>`, `<details open ontoggle>`, `autofocus` + `onfocus`).
* **URL schemes** are case-insensitive. Leading/trailing C0 control characters and spaces are stripped, and tab or
  newline characters inside the URL are removed. So `JavaScript:`, ` javascript:` and `java&#9;script:` all run
  (*filter-website-scheme*). `javascript:` URLs are percent-decoded before execution (*framework-react-url*).
* **Fragments are never sent to the server**, so server-side logging and filtering cannot see `#…` payloads
  (*dom-files-hash-route*).
* **Browsers percent-encode** `"`, `<`, `>`, space and backtick in the path and query of URLs they send, and
  servers usually decode them again (*reflected-not-found*).

## The scripting flag and `<noscript>` (mutation XSS)

Whether `<noscript>` content is markup depends on whether scripting is enabled for the document doing the
parsing:

| Parser | Scripting | `<noscript>` content |
|---|---|---|
| `DOMParser.parseFromString(…, 'text/html')`, `<template>` contents | disabled | normal markup (elements, comments) |
| `element.innerHTML = …` in a page | enabled | raw text up to `</noscript>` |
| htmlparser2 (server) | n/a | always normal markup (also for `<noembed>`, `<noframes>`) |

*mxss-client-reparse* uses this: the sanitizer inspects a DOMParser tree in which the payload is a comment, then
serialises it. On re-parse with scripting enabled, `</noscript>` inside the comment ends the element and the
`<img onerror>` that follows becomes real.

### Chromium's attribute-serialisation change

Since mid-2025 (around Chrome 138; verified in the Chromium used here), the HTML serialiser escapes `<` and `>` inside attribute values (`title="&lt;…&gt;"`).
This closed a family of classic mXSS vectors that hid `</noscript>` or `</style>` **in an attribute**. Comment
data is still serialised verbatim, which is why the client-side lab uses a comment. The server-side lab's custom
serialiser follows the old behaviour (escaping only `&` and `"`), which is what the
`<noembed><b title="</noembed>…">` payload exploits. This is a good example of why mXSS findings must be
verified in the target browser, not reasoned about in the abstract.

## What the browser protects, and what it does not

| Feature | Status in this lab | Effect |
|---|---|---|
| Same-origin policy | Active | Injected script is confined to the origin it runs in. The dashboard is a different origin (port 8290) and refuses cross-origin writes. |
| HttpOnly cookies | Active (`nc_session`) | Injected script cannot read the session cookie. It can still act as the user through same-origin requests, which is why XSS remains critical. |
| SameSite=Lax cookies | Active | Limits cross-site request forgery; does not affect XSS, which is same-origin. |
| XSS Auditor | Removed from Chromium in 2019 | No reflected-XSS filtering in modern browsers. |
| React escaping | Active in React islands | Text children and attribute values are escaped; React 19 replaces `javascript:` URLs in `href`/`src` with a throwing URL. Does not cover `dangerouslySetInnerHTML`, imperative DOM/`location` APIs, or SSR state you serialise yourself. |
| HSTS preload | Active | Real-world side effect: `http://app:3000` is upgraded to HTTPS because `.app` is a preloaded TLD; the lab network uses the alias `nexaconnect`. |
| Content-Security-Policy | **Not sent by NexaConnect** | Deliberate, so that each secure implementation shows its own fix. A strict CSP is recommended in production as defence in depth (see remediation.md). The dashboard does send a strict CSP. |
| Trusted Types | Not enabled | Would make `innerHTML`-style sinks reject strings in DOM labs; see remediation.md. |

The lab does **not** weaken any browser security control: Chromium runs with its defaults (no
`--disable-web-security`, no relaxed site isolation). Playwright launches Chromium without the OS-level sandbox
inside the container, as the official image recommends. That changes process isolation, not web security
behaviour.

## Delivery and interaction

PortSwigger-style "victim" simulation is a deliberate simplification. Real victims may not click links, and
browsers show dialogs differently. The validator signs in as the victim, follows the lab's
`victim_steps` (for example *open the link*, *click Continue*, *click Quick view*) and observes Chromium's own
dialog events. It never inspects your payload string.
