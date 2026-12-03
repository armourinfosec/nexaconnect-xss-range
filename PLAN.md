# API labs plan: REST, SOAP and GraphQL (25 labs)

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
