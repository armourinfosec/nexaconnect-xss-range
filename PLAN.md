# API labs plan: REST, SOAP and GraphQL (25 labs)

**Status:** built. The range has 80 labs: the 31 original labs (1–31), the 25 API labs planned first (32–56) and
the 24 Very Hard and Insane API labs planned further down (57–80). The counts below are the plan's own, at the time.

Spec: `templates/api-labs.md` (user decision 2026-12-03). This range teaches XSS, so in every lab the API is how the
payload gets **in** (stored through the API and rendered in pages) or **out** (JSON read by DOM sinks, an API
answer served as HTML, GraphQL errors shown in the UI). Completion is decided by the existing validator, unchanged:
an `alert()`/`confirm()`/`prompt()` dialog on the NexaConnect origin, on the lab's route, in the victim's Chromium.

## Where the APIs live (NexaConnect, `127.0.0.1:8280`, through the existing gateway)

| API | Entry point | Documentation | Authentication |
|---|---|---|---|
| REST v2 (mobile and partner API) | `/api/v2` | OpenAPI 3.1 at `/api/v2/openapi.json` | `Authorization: Bearer <API key>` (key on the Developers page) or the web session + `X-CSRF-Token` |
| REST v1 (deprecated, still live) | `/api/v1` | none (v2 document says it is deprecated) | as v2 |
| REST v2 internal | `/api/v2/internal` | `/api/v2/internal/openapi.json`, not linked anywhere | as v2 |
| SOAP `DirectorySync` (legacy HR directory) | `/soap/DirectorySync` | WSDL at `/soap/DirectorySync?wsdl`, operation pages at `?op=<Operation>` | WS-Security `UsernameToken` (account name + password) |
| SOAP `CalendarSync` (legacy calendar) | `/soap/CalendarSync` | WSDL at `/soap/CalendarSync?wsdl` | WS-Security `UsernameToken` |
| GraphQL (newer web client) | `/graphql` (POST JSON, GET queries, explorer page in a browser) | introspection (on unless a lab turns it off) | web session + `X-CSRF-Token`, or the API key |

The way in a real product gives: a **Developers** page (`/developers`) with the API key, the three entry points and
an **API console** (`/developers/console`: method, path, headers, body, response) that the regression tests also use
for requests the validator's step language cannot send (XML bodies, custom headers). New app features that the APIs
feed: **My tasks** (`/tasks`, `/tasks/:id`), **Activity** (`/activity`), weekly **task report** (`/reports/tasks`),
**Calendar** (`/calendar`), **Directory** (`/directory`), a React **profile card** on `/people/:handle`, **Kudos**
(`/kudos`), **Standups** (`/standups`), the React **kudos widget** on `/dashboard`, admin **Sync log** (`/admin/sync`)
and **Digest** (`/admin/digest`). No training wording in any of them.

Rules kept: no new published port (the gateway already proxies every path of 8280 to the app); SOAP XML is parsed with
`saxes` (pinned) and every DTD is refused, so there are no entities beyond the five predefined ones and character
references; CDATA works. GraphQL uses `graphql` (pinned). Both are installed at image build time. Each lab is one
vulnerable branch in `#region lab:<id>` blocks, off unless that lab is active, like the existing 31.

## The 25 labs

Order continues after lab 31: REST, then SOAP, then GraphQL, each Beginner to Advanced. Categories `rest-api`,
`soap-api`, `graphql-api`; `technique` is one of the range's existing categories.

| # | id | Title | API | Level | Technique | Rendering context (route) | API-only skill |
|---|---|---|---|---|---|---|---|
| 32 | `rest-project-error-html` | Reflected XSS in a REST API error served as HTML | REST | Beginner | reflected | `text/html` error document (`/api/v2/projects/{code}`) | path parameter; spotting an API answering as HTML |
| 33 | `rest-availability-note` | Stored XSS in an availability note set through the REST API | REST | Beginner | stored | element content on the People directory (`/people`) | nested JSON object (`availability.note`) read from the OpenAPI schema; no web form sets it |
| 34 | `rest-task-labels` | DOM XSS from task labels in the REST API's JSON | REST | Beginner | dom | `innerHTML` label chips (`/tasks`) | typed JSON body: integer `assignee_id`, array `labels` |
| 35 | `rest-update-content-type` | Switching the content type past the JSON sanitizer | REST | Intermediate | filter-bypass | rich text in project updates (`/projects/P-1042`) | same endpoint, JSON → form body |
| 36 | `rest-v1-task-comments` | Stored XSS through the v1 API that is still live | REST | Intermediate | stored | task comment thread (`/tasks/:id`) | `/api/v1` still answering beside `/api/v2` |
| 37 | `rest-task-sort-error` | DOM XSS through the sort parameter's error message | REST | Intermediate | dom | `innerHTML` status line (`/tasks?sort=`) | sort parameter grammar; the API's 400 error echoes the field |
| 38 | `rest-activity-cursor` | Script-block XSS through an encoded pagination cursor | REST | Advanced | context | JS string inside `<script>`, `</script>` break-out (`/activity?cursor=`) | decoding, editing and re-encoding a base64url JSON cursor |
| 39 | `rest-batch-weekly-report` | Second-order XSS through the REST batch endpoint | REST | Advanced | second-order | stored report HTML (`/reports/tasks/:id`) | `POST /api/v2/batch` skips the per-route validation |
| 40 | `rest-internal-profile-links` | React props from an undocumented REST endpoint | REST | Advanced | framework | React element props spread (`/people/alex.rivera`) | finding the internal OpenAPI document next to the public one |
| 41 | `soap-operation-help` | Reflected XSS in the SOAP service's operation page | SOAP | Beginner | reflected | element content (`/soap/DirectorySync?op=`) | WSDL operations and the service's `?op=` pages |
| 42 | `soap-event-subject` | Stored XSS in a calendar event published over SOAP | SOAP | Beginner | stored | element content (`/calendar`) | WSDL → envelope, `SOAPAction` header, `UsernameToken` |
| 43 | `soap-note-cdata` | CDATA past the directory sync's markup check | SOAP | Beginner | filter-bypass | element content (`/directory`) | CDATA sections are not text nodes to a SAX check |
| 44 | `soap12-meeting-link` | `javascript:` meeting links through the SOAP 1.2 binding | SOAP | Intermediate | context | URL in an `href` attribute (`/calendar`) | SOAP 1.2: `application/soap+xml; action=…`, 1.2 envelope namespace |
| 45 | `soap-sync-extensions` | DOM XSS from an array of directory extensions | SOAP | Intermediate | dom | `innerHTML` details list (`/directory`) | array and complex-type parameters (`SyncContacts`) |
| 46 | `soap-wsse-username` | Second-order XSS through a WS-Security username | SOAP | Intermediate | second-order | stored sync report HTML (`/admin/sync/reports/:id`) | WS-Security `UsernameToken` header fields |
| 47 | `soap-namespace-confusion` | Namespace confusion between the XML sanitizer and the page | SOAP | Advanced | mutation | XHTML serialised into HTML (`/calendar`) | XML namespaces (default namespace on foreign elements) |
| 48 | `soap-fault-hidden-element` | A SOAP fault names the element a React card trusts | SOAP | Advanced | framework | React `dangerouslySetInnerHTML` (`/people/alex.rivera`) | SOAP faults as an error oracle (expected-elements fault) |
| 49 | `graphql-kudos-mutation` | Stored XSS through a GraphQL mutation | GraphQL | Beginner | stored | element content (`/kudos`) | mutations and input objects (the client only offers preset messages) |
| 50 | `graphql-explorer-query` | Textarea break-out in the GraphQL explorer's GET query | GraphQL | Beginner | context | RCDATA inside `<textarea>` (`/graphql?query=`) | GET queries |
| 51 | `graphql-alias-moderation` | Aliases past per-field moderation | GraphQL | Intermediate | filter-bypass | element content (`/standups`) | aliases |
| 52 | `graphql-deprecated-html` | A deprecated input field found by introspection | GraphQL | Intermediate | framework | React `dangerouslySetInnerHTML` (`/dashboard`) | introspection with `includeDeprecated` |
| 53 | `graphql-error-message` | DOM XSS from GraphQL error messages shown in the UI | GraphQL | Intermediate | dom | `innerHTML` error banner (`/kudos#filter=`) | variables with JSON types; the error format echoing a variable |
| 54 | `graphql-richtext-scalar` | A custom scalar checked only in literals | GraphQL | Advanced | filter-bypass | rich text (`/standups`) | custom scalar: `parseLiteral` vs `parseValue` (variables) |
| 55 | `graphql-batch-digest` | Second-order XSS through a batched GraphQL request | GraphQL | Advanced | second-order | stored digest HTML (`/admin/digest/:id`) | batched operations (array body) |
| 56 | `graphql-suggestion-srcdoc` | Field suggestions lead to an srcdoc preview | GraphQL | Advanced | context | `<iframe srcdoc>` attribute (`/kudos`) | field suggestions ("Did you mean …?") with introspection off |

## Checks

**Split** (spec table: REST 9 = 3/3/3, SOAP 8 = 3/3/2, GraphQL 8 = 2/3/3):

| API | Beginner | Intermediate | Advanced | Total |
|---|---|---|---|---|
| REST | 32, 33, 34 | 35, 36, 37 | 38, 39, 40 | 9 |
| SOAP | 41, 42, 43 | 44, 45, 46 | 47, 48 | 8 |
| GraphQL | 49, 50 | 51, 52, 53 | 54, 55, 56 | 8 |
| **Total** | **8** | **9** | **8** | **25** |

**Technique rule** (every existing category is the technique of at least one API lab):

| Technique | Labs | Count |
|---|---|---|
| reflected | 32, 41 | 2 |
| stored | 33, 36, 42, 49 | 4 |
| dom | 34, 37, 45, 53 | 4 |
| context | 38, 44, 50, 56 | 4 |
| filter-bypass | 35, 43, 51, 54 | 4 |
| mutation | 47 | 1 |
| second-order | 39, 46, 55 | 3 |
| framework | 40, 48, 52 | 3 |

**API skills covered.** REST: typed JSON (33, 34), content type (35), path and query parameters (32, 37), old
version still live (36), sort parameter (37), encoded cursor (38), batch endpoint (39), undocumented endpoint next to
the OpenAPI document (40). SOAP: WSDL (41, 42), `SOAPAction` (42), SOAP 1.2 (44), namespaces (47), CDATA (43),
`UsernameToken` (46), faults as an oracle (48), arrays and complex types (45). GraphQL: mutations and input objects
(49), GET queries (50), aliases (51), introspection (52), variables with JSON types (53, 54), custom scalars (54),
batching (55), field suggestions (56). Not used: REST method override and header parameters, GraphQL fragments and
nested-field arguments.

**Rendering contexts spread** like the existing 31: HTML documents served by the API, element content, `innerHTML`,
URL attributes, `<script>` blocks, RCDATA (`<textarea>`), `srcdoc`, React props and `dangerouslySetInnerHTML`,
XML serialised into HTML, stored reports.

**Victims:** Priya Shah (colleague) for most; Dana Whitfield (administrator) for the sync report (46) and the digest
(55). Delivery by link for 32, 37, 38, 41, 50, 53; stored for the rest.

## Per-lab completeness

Each lab gets everything the existing 31 have: a manifest with every existing field plus `technique`, `api` and
`api_entry` (endpoint and documentation), vulnerable and secure branches in `#region lab:<id>` blocks, completion
by the existing validator, hints, a walkthrough with the exact requests (curl for REST, raw HTTP for SOAP and
GraphQL), source-to-sink data flow, root cause and remediation, a regression (exploit works on the vulnerable
build, blocked on the secure build, generated by `tests/labs.spec.js` like every other lab), and reset by the
existing launch/reset (the database is rebuilt from `db/schema.sql` + `db/seed.sql`).

## Academy and README

- Category chips `REST API`, `SOAP API`, `GraphQL API` with counts after the existing eight; progress, totals and
  difficulty bars include the new labs.
- API lab cards and lab pages show the technique as a second category badge after the API badge; the lab page names
  the API type and its entry point (base URL, WSDL or GraphQL endpoint).
- README: lab counts (56 labs, 11 categories), the API labs listed under their three categories, and an "API labs"
  section saying where each API lives and how to reach it.

## Build order

1. REST infrastructure (API keys, `/api/v2`, `/api/v1`, OpenAPI, batch, Developers page and console, Tasks, Activity,
   task report, profile card) and labs 32–40, plus the academy and README changes. Full `./nexaconnect test`, commit.
2. SOAP infrastructure (parser, envelopes 1.1/1.2, WS-Security, faults, WSDLs, `?op=` pages, Calendar, Directory,
   Sync log) and labs 41–48. Full test run, commit.
3. GraphQL infrastructure (schema, POST/GET, explorer, batching, introspection switch, Kudos, Standups, Digest,
   dashboard widget) and labs 49–56. Full test run, commit.

---

# Very Hard and Insane API labs (24)

Spec: `templates/hard-labs.md` (user decision 2026-12-03 18:08 IST, replacing an earlier reading of 8 labs). Two
levels above Advanced, `very-hard` and `insane` (this range writes difficulties in lower case), all of them API labs:
4 Very Hard and 4 Insane for each of REST, SOAP and GraphQL. Order continues after lab 56: REST Very Hard (57–60),
REST Insane (61–64), SOAP Very Hard (65–68), SOAP Insane (69–72), GraphQL Very Hard (73–76), GraphQL Insane (77–80).
Ids follow the range's slug scheme (`rest-…`, `soap-…`, `graphql-…`; Insane ids carry `-ins-`).

Completion stays the existing validator's: a dialog on the NexaConnect origin, on the lab's route, in the victim's
Chromium. **Insane objective:** every Insane chain ends in the victim's browser on a page holding the anti-forgery
token of *that* sign-in (`meta[name=csrf-token]`, new at every sign-in, so no account password reveals it). The
learner's script shows it with `alert()`; the academy's result panel prints the dialog text, and the solution script
prints it from the verify answer. Every solution script is Python 3 (standard library), takes `--app` and `--academy`
base URLs, launches the lab through the academy, runs the exploit as the attacker and asks the academy to verify.

Hard-level lab pages keep the vulnerable parameter to themselves: the academy shows the lab's input, sink, data flow,
source excerpts and root cause only after the lab is solved or the walkthrough is opened; hints stay behind the hint
button. Browser behaviour each design relies on was checked in Chromium 149 first (XHTML-namespaced markup runs in a
`text/xml` document but `application/soap+xml` is downloaded; `<style>` becomes markup inside SVG; a `<noscript>`
comment survives a DOMParser round trip and breaks out in the page; tabs inside a URL scheme are dropped).

## The 24 labs

| # | id | Title | API | Level | Technique | Rendering context (route) |
|---|---|---|---|---|---|---|
| 57 | `rest-release-notes-duplicate-keys` | Release notes past the edge rules | REST | Very Hard | stored | element content (`/releases`) |
| 58 | `rest-status-csp-callback` | A status page CSP and a callback the old API still honours | REST | Very Hard | context | `<script src>` under `script-src 'self'` (`/status`) |
| 59 | `rest-bookmark-scheme-tab` | A bookmark scheme check and the URL parser | REST | Very Hard | dom | `a.href` set by script, then clicked (`/bookmarks`) |
| 60 | `rest-contacts-import-entities` | A blind CSV import that decodes entities | REST | Very Hard | filter-bypass | table cells of an import review (`/admin/imports/:id`) |
| 61 | `rest-ins-shared-view` | A shared task view with rich column headers | REST | Insane | dom (+ filter-bypass) | `innerHTML` column headers (`/views/:id`) |
| 62 | `rest-ins-api-error-console` | Escalating an API error to the admins' console | REST | Insane | second-order (+ filter-bypass) | admin error page (`/admin/api-errors/:ref`) |
| 63 | `rest-ins-team-handbook-template` | Handbook revisions and a client-side template | REST | Insane | framework (+ stored) | client template expressions (`/teams/:slug/handbook`) |
| 64 | `rest-ins-postmortem-svg` | Postmortems in the reliability timeline | REST | Insane | mutation (+ second-order) | `<style>` re-parsed inside an SVG timeline (`/admin/reliability/:id`) |
| 65 | `soap-helpdesk-utf16` | UTF-16 past the helpdesk sync's edge rules | SOAP | Very Hard | stored | element content (`/support/partner-tickets`) |
| 66 | `soap-reporting-multiref` | SOAP-encoded multi-refs past the schema check | SOAP | Very Hard | filter-bypass | element content (`/admin/report-schedules`) |
| 67 | `soap-agenda-mtom` | An MTOM attachment the XML filter never reads | SOAP | Very Hard | dom | `innerHTML` agenda preview (`/meetings`) |
| 68 | `soap-status-httpget-cdata` | The legacy HTTP GET binding echoes into CDATA | SOAP | Very Hard | reflected | XML document rendered by the browser (`/soap/StatusSync/GetComponentStatus`) |
| 69 | `soap-ins-vcard-import` | A vCard import found in an imported WSDL | SOAP | Insane | stored (+ filter-bypass) | element content (`/contacts/:id`) |
| 70 | `soap-ins-expense-approval` | An expense claim in the approver's script block | SOAP | Insane | context (+ second-order) | JavaScript string in an inline script (`/admin/approvals/:id`) |
| 71 | `soap-ins-minutes-noscript` | Meeting minutes and a sanitiser's DOMParser | SOAP | Insane | mutation (+ dom) | `innerHTML` after a DOMParser round trip (`/meetings/:id`) |
| 72 | `soap-ins-partner-reply-template` | A partner reply signature in a client-side template | SOAP | Insane | framework (+ stored) | client template expressions (`/support/partner-tickets/:id`) |
| 73 | `graphql-lint-alias-oracle` | A one-bit lint, a rate limit and aliases | GraphQL | Very Hard | dom | `innerHTML` shout-outs (`/shoutouts`) |
| 74 | `graphql-string-escape-edge` | GraphQL string escapes behind the edge rules | GraphQL | Very Hard | filter-bypass | element content (`/channels`) |
| 75 | `graphql-spotlight-nested-html` | Union-typed bodies in a React spotlight | GraphQL | Very Hard | framework | React `dangerouslySetInnerHTML` (`/spotlight`) |
| 76 | `graphql-nested-skills-export` | Deeply nested skills in the people export | GraphQL | Very Hard | second-order | stored export HTML (`/admin/people-export/:id`) |
| 77 | `graphql-ins-introspection-import` | A shout-out import only introspection shows | GraphQL | Insane | stored (+ filter-bypass) | element content (`/shoutouts`) |
| 78 | `graphql-ins-recognition-report` | A recognition report that writes entities back as markup | GraphQL | Insane | mutation (+ second-order) | citation HTML re-serialised without entity encoding in an admin report (`/admin/recognition/:id`) |
| 79 | `graphql-ins-client-error-console` | A reported GraphQL error in the admins' error console | GraphQL | Insane | context (+ second-order) | JavaScript template literal in an inline script (`/admin/client-errors/:id`) |
| 80 | `graphql-ins-draft-preview-link` | A draft preview link and a Relay node | GraphQL | Insane | dom (+ reflected) | `innerHTML` preview from a link (`/drafts/preview#…`) |

**Split** (spec table): REST 4 Very Hard (57–60) + 4 Insane (61–64); SOAP 4 + 4 (65–72); GraphQL 4 + 4 (73–80).
**Techniques:** reflected 68 · stored 57, 65, 69, 77 · dom 59, 61, 67, 73, 80 · context 58, 70, 79 · filter-bypass
60, 66, 74 · mutation 64, 71, 78 · second-order 62, 76 · framework 63, 72, 75 — all eight used, on all three APIs
except reflected (SOAP only) and second-order (REST and GraphQL). Insane chains each add a second technique (80's
link is delivered like a reflected one).

## Very Hard: the rules each lab meets (at least two)

| # | Layered defences | Weak oracle | Quirk to identify first | Unusual way in |
|---|---|---|---|---|
| 57 | edge rule set on JSON bodies + script/handler stripping + 48-character limit | | duplicate JSON keys: the edge reads the first, the API the last | |
| 58 | handler and `javascript:` filter + page CSP `script-src 'self'` + callback-name charset | | fingerprint the CSP, then find a same-origin script: v1's `status.js?callback=`, found by version negotiation | |
| 59 | edge rule on `javascript:` + API check for `://` + 200 characters | | the URL parser drops tabs and newlines; `%0a` ends a `//` comment | URLs can only be set through the API (the page offers presets) |
| 60 | tag-start filter, then HTML-entity decoding | import job answers counts only, rejected rows are not explained | | a `text/csv` import file |
| 65 | edge rules over every XML spelling of `<` + 120-character subject | | the SOAP stack decodes the body in the charset of the Content-Type (UTF-16), the edge reads bytes | |
| 66 | literal-schema validation + plain-text check on the operation element + 80 characters | | the legacy `rpc/encoded` binding resolves SOAP-encoding `href="#id"` multi-refs | the value sits outside the operation element |
| 67 | markup check on the XML + attachment content-type allowlist + 2 KB | | XOP `Include` resolution | an MTOM attachment part (`multipart/related`) |
| 68 | `<script` and handler filter + the value wrapped in CDATA | | the ASMX-style HTTP GET binding answers `text/xml`, which the browser renders as XML: only XHTML-namespaced markup runs, after a `]]>` | |
| 73 | tag and event allowlist + 40 characters | `lint` answers one bit, posting answers "Not allowed", 20 requests a minute: aliases (or a batch) put many probes in one request | | |
| 74 | edge rules on the JSON-decoded query and variables + 60 characters | | GraphQL string escapes (`\u003c`) are decoded by GraphQL, after the edge looked | |
| 75 | sanitiser on `body.html` + React text escaping for every other card | | the client picks the component from `__typename`, resolved from the stored body | a nested input (`body.sections[].html`) the sanitiser never visits |
| 76 | moderation of strings two levels deep + 60 characters | mutations answer `accepted` only, refusals are not explained | | a third-level nested argument (`skills[].endorsements[].note`) |

## Insane: the chains

Each chain: at least three attacker steps, each needing the previous result; the lab's own API carries the key step;
a page or another API carries at least one step; finding the way in is the first step; the last step runs script
in the victim's browser and shows that sign-in's anti-forgery token.

| # | Way in (step 1) | Key API step (2) | Page / other API step (3) | Victim, final page |
|---|---|---|---|---|
| 61 | `/api/v2/internal/openapi.json` (named by the internal endpoints' `Link` header) lists views, which only the internal API can create | REST `POST /api/v2/internal/views` with `columns[].label` as an object `{text, html}`: the plain-text check reads strings only → view id | page `/views/<id>`: **Share with team** (owner-only button, no API) → notification | Priya, from Notifications → `/views/<id>` |
| 62 | API errors carry `support_ref` and `Link: </admin/api-errors/API-…>; rel="help"` (an admin-only page); Support's Reference field escalates an error | REST request that fails validation with an `X-Client-Name` header: the edge strips `<>`, the console percent-decodes for display → error ref | page `/support/tickets/new` with Reference = that ref (escalation) | Dana, Admin → API errors → the escalated error |
| 63 | only team leads see **Edit handbook**; revisions live in the REST API, publishing on the page | REST `POST /api/v2/teams/design/handbook/revisions`: HTML-encoded on save, `{{ }}` kept → revision id | page: open the revision and **Publish** (lead-only) | Priya opens `/teams/design/handbook`, which compiles the handbook as a template |
| 64 | an incident's `postmortem` is only in the internal OpenAPI and only its commander may write it | REST: create an incident (id), then `PUT /api/v2/internal/incidents/{id}/postmortem` (sanitize-html with themeable `<style>` kept) | page `/incidents/<id>`: **Mark resolved** (resolved incidents enter the report) | Dana builds the weekly reliability report: postmortems sit inside an SVG timeline |
| 69 | ContactExchange's WSDL imports `?wsdl=legacy`, which adds `ImportVCard` (not on the service page) | SOAP `ImportVCard`: the plain-text check reads the vCard as text, quoted-printable values are decoded afterwards → card id | page `/contacts/<id>`: **Share** with Priya → notification | Priya opens the shared card |
| 70 | Expenses names ExpenseSync, the service of the mobile app (not on the Developers page); its WSDL sits where every SOAP service's does | SOAP `SubmitClaim`: `<`/`>` refused, but the approver page writes Merchant into a JS string escaping only quotes → claim id | page `/expenses/<id>`: **Send for approval** | Dana opens the claim in Approvals |
| 71 | DocumentExchange's `PublishMinutes` is only in the WSDL's SOAP 1.2 binding (room panels) | SOAP 1.2 `PublishMinutes` (XHTML; `noscript` allowed for exported fallbacks, comments kept) → minutes id | REST `PUT /api/v2/meetings/{id}/minutes` (attach), then the page | Priya opens `/meetings/<id>`: the client sanitises in a DOMParser document, then `innerHTML` |
| 72 | HelpdeskSync's WSDL documents `AddPartnerReply`, which the service page does not list | SOAP `SubmitPartnerTicket` → ticket id, then `AddPartnerReply` with a signature placeholder (HTML-encoded, `{{ }}` kept; names that reach code are blocked, `import()` names nothing) | page `/support/partner-tickets/<id>`: **Ask a colleague** → notification | Priya opens the partner ticket, which compiles signature placeholders |
| 77 | `importShoutouts` appears only in introspection (the client never calls it) | GraphQL `importShoutouts`: the check runs before NFKC normalisation (fullwidth `＜` → `<`) → import id | page `/shoutouts/imports/<id>`: **Approve** (team lead) | Priya opens `/shoutouts` |
| 78 | introspection shows `formatCitation` (citation editor, beta), which the Recognition page never calls | GraphQL `nominate` → id, then `formatCitation`: sanitize-html keeps entity-encoded text (`&lt;img …&gt;`) | page `/recognition/<id>`: **Submit** (no API) | Dana builds the recognition report, which parses each citation and writes it back with `encodeEntities: false` |
| 79 | errors of the newer fields carry `extensions.traceId`; introspection shows `reportClientError` (reports listed under Account › Reported errors) | GraphQL `spotlightPost(slug: "${…}")` fails, the message repeats the slug → trace id → `reportClientError` → report id | page `/account/reported-errors`: **Escalate** (no API) → notification | Dana opens the escalated error: the message is written into a template literal (backticks and `</` escaped, `${…}` evaluated) |
| 80 | introspection shows `Query.node(id: ID!)` and a `Draft` type the client never asks for | GraphQL `saveDraft` with a markup title (titles are text, `bodyHtml` is sanitised) → Relay id (base64 `Draft:<n>`) | page `/drafts/preview#<id>` writes the id into its query text: a link that closes the string, aliases `bodyHtml: title` and comments out the rest with `#` (delivered to the victim) | Priya opens the link: the preview writes `bodyHtml` (the title) with `innerHTML` |

## Build order (one commit per API type)

1. Academy: `very-hard` / `insane` in bars, filter, badges, progress and totals (both themes; tokens and badge rules
   from `templates/academy-layout/academy.css`), hard-level gating of the lab details. REST labs 57–64, each
   solution script run end to end on a throwaway copy of the range (own compose project and ports, removed after).
   Full `./nexaconnect test`, commit.
2. SOAP labs 65–72 the same way, commit.
3. GraphQL labs 73–80 the same way, commit.
