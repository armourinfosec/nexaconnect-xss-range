# Architecture

NexaConnect XSS Range is four Docker Compose services. The vulnerable business application, the training
dashboard and the browser validator share one **internal** network with no external route. A small nginx
gateway is the only container that is also on a normal bridge network, and it publishes the app and the
dashboard on `127.0.0.1` by default, or on the LAN address given to `./nexaconnect up <address>` for a trusted
lab network.

```
            host (127.0.0.1 by default)
   ┌───────────────┬──────────────────┐
   │ :8280         │ :8290            │
   ▼               ▼                  │
┌─────────────────────────┐           │      network "edge" (bridge, ports published)
│ gateway  (nginx 1.27)   │───────────┘
└──────────┬──────────────┘
           │ network "labnet" (internal: true — no internet, no host access)
   ┌───────┴──────────────┬─────────────────────────────┐
   ▼                      ▼                             ▼
┌───────────────┐   ┌──────────────────┐       ┌────────────────────────┐
│ app :3000     │◀──│ dashboard :4000  │──────▶│ validator :7000        │
│ NexaConnect   │   │ XSS Academy      │       │ Playwright + Chromium  │
│ control :9100 │◀──┴──────────────────┘       └──────────┬─────────────┘
└───────▲───────┘   (control API, token)                  │ browses http://nexaconnect:3000
        └─────────────────────────────────────────────────┘ only (all other requests aborted)
```

| Service | Image / stack | Ports (internal) | Published | Purpose |
|---|---|---|---|---|
| `app` | Node.js 24, Express 5, EJS, React 19, SQLite (`node:sqlite`) | 3000 (business), 9100 (control) | 3000 via gateway as `127.0.0.1:8280` | NexaConnect |
| `dashboard` | Node.js 24, Express 5, vanilla JS | 4000 | via gateway as `127.0.0.1:8290` | XSS Academy |
| `validator` | `mcr.microsoft.com/playwright:v1.65.1-noble` | 7000 | never | Victim simulation and regression tests |
| `gateway` | `nginx:1.27-alpine` | 8080, 8090 | `127.0.0.1:8280`, `127.0.0.1:8290` | Reverse proxy |

The app's lab-control port (9100) and the validator are never proxied. All containers drop all Linux
capabilities (the gateway adds back only `CHOWN`, `SETUID` and `SETGID` for nginx), run with
`no-new-privileges`, and the app, dashboard and gateway have read-only root filesystems.

## NexaConnect (services/app)

A conventional server-rendered Express application with React where it is useful:

| Area | Routes | Rendering |
|---|---|---|
| Auth | `/login`, `/register`, `/logout` | EJS |
| Home | `/dashboard` (+ `/api/activity`) | EJS + client-rendered activity feed |
| Search | `/search` | EJS |
| Projects | `/projects`, `/projects/new`, `/projects/[projectId]`, `/projects/[projectId]/comments`, `/projects/[projectId]/settings`, `/projects/[projectId]/docs/[docId]` | EJS, rich-text editor |
| Teams | `/teams`, `/teams/[slug]` (+ `/api/teams/[slug]/members`) | EJS + client template engine + client-rendered people grid |
| Discussions | `/discussions`, `/discussions/[id]` (+ `/api/discussions/[id]/posts`) | EJS + client-sanitised posts |
| Support | `/support/tickets`, `/support/tickets/new`, `/support/tickets/[number]`, `/support/console`, `/support/console/[number]`, `/support/help` | EJS + client-side help search |
| Messages | `/messages`, `/messages/[id]`, `/messages/new` | React single-page view |
| Notifications | `/notifications` (+ `/api/notifications`) | client-rendered |
| Files | `/files`, `/files/[id]/raw`, `/files/[id]/download` | client-side hash router |
| People | `/people`, `/people/[handle]`, `/account/profile`, `/account/security` | EJS + client-rendered profile header |
| Integrations | `/integrations`, `/integrations/[slug]` | **React SSR + hydration** |
| Reports | `/reports`, `/reports/generate`, `/reports/[id]/print`, `/reports/custom` | EJS + client charts/calculator |
| Admin | `/admin`, `/admin/users`, `/admin/reports`, `/admin/reports/[id]`, `/admin/audit` | EJS |
| Links | `/go?next=` | EJS interstitial |
| Tasks | `/tasks`, `/tasks/[id]`, `/reports/tasks`, `/reports/tasks/[id]` | client page on the REST API; EJS task thread and stored report |
| Activity | `/activity?cursor=` | EJS + inline feed state, paged with REST cursors |
| Releases, Status, Incidents, Bookmarks, Task views, Handbooks | `/releases`, `/status`, `/incidents/[id]`, `/bookmarks`, `/views`, `/views/[id]`, `/handbooks`, `/teams/[slug]/handbook`, `/teams/[slug]/handbook/revisions`, `/teams/[slug]/handbook/revisions/[id]` | EJS (`/status` with its own CSP) and client pages on the REST API (bookmark links, task view headers, the handbook's placeholders) |
| Imports, API errors, Reliability | `/admin/imports`, `/admin/imports/[id]`, `/admin/api-errors`, `/admin/api-errors/[ref]`, `/admin/reliability`, `/admin/reliability/[id]` | EJS; stored import reviews and reliability reports |
| Developers | `/developers`, `/developers/console` | EJS; API key, entry points, in-browser API console |
| REST API | `/api/v2/…` (OpenAPI at `/api/v2/openapi.json`), `/api/v2/internal/…`, `/api/v1/…` (deprecated) | JSON |
| SOAP services | `/soap/DirectorySync`, `/soap/CalendarSync`, `/soap/HelpdeskSync`, `/soap/ReportingService`, `/soap/DocumentExchange`, `/soap/StatusSync` (also `/soap/StatusSync/GetComponentStatus?Component=`), `/soap/ContactExchange`, `/soap/ExpenseSync` (`?wsdl`, `?op=`) | XML; HTML service pages |
| Partner tickets, Meetings, Contacts, Expenses | `/support/partner-tickets`, `/support/partner-tickets/[id]`, `/meetings`, `/meetings/[id]`, `/contacts`, `/contacts/[id]`, `/expenses`, `/expenses/[id]` | EJS + client pages (agenda previews, minutes from `/api/v2/meetings/:id`, signature placeholders) fed by the SOAP services |
| Approvals, Report schedules | `/admin/approvals`, `/admin/approvals/[id]`, `/admin/report-schedules` | EJS; the approval page hands the claim to an inline script |
| Calendar, Directory | `/calendar`, `/directory` | EJS (+ client-rendered partner contacts) fed by the SOAP services |
| Sync log | `/admin/sync`, `/admin/sync/reports/[id]` | EJS; stored report |
| GraphQL | `/graphql` (JSON API; the explorer when a browser asks for HTML) | JSON; EJS explorer |
| Kudos, Standups | `/kudos`, `/standups`, Kudos widget on `/dashboard` | EJS + client pages and a **React** widget on the GraphQL API |
| Standup digest | `/admin/digest`, `/admin/digest/[id]` | EJS; stored report |
| Shout-outs, Channels, Spotlight | `/shoutouts`, `/shoutouts/imports/[id]`, `/channels`, `/spotlight` | client page on the GraphQL API (shout-out feed), EJS (imported shout-outs, channel topics) and a **React** widget (spotlight posts) |
| Recognition, Reported errors, Draft preview | `/recognition`, `/recognition/[id]`, `/account/reported-errors`, `/drafts/preview#<id>` | EJS; the draft preview is a client page that fetches the draft with GraphQL `node(id)` |
| People export, Recognition report, Client errors | `/admin/people-export`, `/admin/people-export/[id]`, `/admin/recognition`, `/admin/recognition/[id]`, `/admin/client-errors`, `/admin/client-errors/[id]` | EJS; stored exports and reports built from GraphQL data; the client error page hands its headline to an inline script |

### APIs

The API labs use NexaConnect's own APIs, served by the app on its usual port through the gateway (no new
published port; the gateway proxies every path of 8280 to the app).

* **REST** (`src/api/rest.js`, `src/api/openapi.js`): API v2 under `/api/v2`, documented by an OpenAPI 3.1 document
  at `/api/v2/openapi.json`. Each v2 operation is declared once in `OPERATIONS` (`prepare`, `validate`, `run`) and
  served both as a route and through `POST /api/v2/batch`. The web client's own endpoints are under
  `/api/v2/internal` (their document, `/api/v2/internal/openapi.json`, is not linked), and the deprecated v1 still
  answers under `/api/v1` with `Deprecation` and `Sunset` headers.
  The newer v2 endpoints (`src/api/rest-workspace.js`: releases, status page incidents, bookmarks, contact imports
  as `text/csv`, team handbook revisions, and the internal task views and incident postmortems) sit behind **edge
  rules** (`src/lib/edge-rules.js`), a request filter like a web application firewall that answers `403
  request_blocked` without naming the rule. Their 4xx answers are logged with a support reference (`API-10001`, …;
  `src/lib/api-errors.js`) that a member can quote in a support ticket to escalate the error to Administration →
  API errors. The raw JSON body is kept as `req.rawBody` for the edge rules. These endpoints feed the Very Hard and
  Insane REST labs and their pages (`/releases`, `/status` with its own CSP, `/bookmarks`, `/views`, `/handbooks`,
  `/incidents/:id`, Administration → Imports, API errors and Reliability).
* **SOAP** (`src/soap/`, `src/routes/soap.js`): `DirectorySync` and `CalendarSync`, document/literal, each with a
  WSDL (`?wsdl`, SOAP 1.1 and 1.2 bindings) and service and operation pages (`?op=<Operation>`, sample requests).
  The binding follows the Content-Type: `text/xml` with `SOAPAction` (1.1) or `application/soap+xml; action=` (1.2);
  faults use the binding's format. Requests are parsed with `saxes` (pinned): a DOCTYPE is refused, so there are no
  DTDs or external entities; the five predefined entities, character references and CDATA work. Callers sign in
  with a WS-Security `UsernameToken` (`PasswordText`); failed sign-ins go to `sync_failures`. Without a token the
  session or API key is used.
  Six newer services (`SOAP_SERVICES` lists the two legacy ones the Sync log counts, `WORKSPACE_SOAP_SERVICES` the
  rest) feed the Very Hard and Insane SOAP labs. A service may bring its own body reader, WSDL and extra routes:
  `HelpdeskSync` (partner tickets and replies; its body reader applies edge rules and decodes the charset of the
  Content-Type), `ReportingService` (SOAP 1.1 rpc/encoded with `href`/`multiRef` references), `DocumentExchange`
  (agendas inline or as MTOM/XOP attachments in `multipart/related`, 400 KB; minutes over SOAP 1.2 only; comments
  kept), `StatusSync` (also the ASMX-style HTTP GET binding, answered as `text/xml`), `ContactExchange` (its WSDL
  imports `?wsdl=legacy`, which describes `ImportVCard`) and `ExpenseSync` (claims from the mobile app; not on the
  Developers page). An operation can be `hidden` (in the WSDL only, not on the service pages) or limited to one
  binding (`bindings: ['1.2']`). Meeting minutes are attached through REST (`src/api/rest-meetings.js`:
  `GET /api/v2/meetings`, `GET /api/v2/meetings/:id`, `PUT /api/v2/meetings/:id/minutes`).
* **GraphQL** (`src/graphql/schema.js`, `src/graphql/workspace.js`, `src/routes/graphql.js`): one schema built with
  `graphql` (pinned): kudos
  (`giveKudos`, `kudos`, `recentKudos`) and standups (`postStandup`, `standups`), with the custom scalars `Date`,
  `DateTime` and `RichText`. `POST /graphql` takes a JSON body (`query`, `variables`, `operationName`) or an array of
  1 to 10 of them (a batch); `GET /graphql?query=` runs queries (not mutations) for clients that ask for JSON and
  opens the explorer for a browser. Parse and validation errors answer 400 in the GraphQL error format.
  Introspection is on, except while `graphql-suggestion-srcdoc` is the active lab (either build), where it is
  refused and only field suggestions remain. Mutations go through a per-field moderation step (`moderated()`).
  The workspace part of the schema (`src/graphql/workspace.js`) adds shout-outs (`shoutouts`, `lintShoutout`,
  `postShoutout`, `importShoutouts`; shout-out checks are limited to 20 requests a minute), channel topics
  (`channels`, `setChannelTopic`), spotlight posts (`spotlightPosts`, `spotlightPost`, `publishSpotlight`; the body is
  a union of `TextBody`, `RichBody` and `SectionedBody`), skills (`mySkills`, `updateSkills`), nominations
  (`nominate`, `formatCitation`, `myNominations`), client error reports (errors of these fields carry
  `extensions.traceId`; `reportClientError`, `myClientErrorReports`) and drafts (`saveDraft`, and the Relay-style
  `node(id)` with base64 `Draft:<n>` ids). Requests that mention `setChannelTopic` pass the edge rules first
  (`graphqlEdge()`, called from `src/routes/graphql.js`), which answer `403` with `REQUEST_BLOCKED`.
* **Authentication**: the browser session (with `X-CSRF-Token` for changes, as everywhere), or a personal API key
  sent as `Authorization: Bearer nxk_…` on `/api`, `/soap` and `/graphql` paths (`loadApiKey` in `lib/auth.js`).
  Requests authenticated by key carry no cookie, so they need no CSRF token. Keys live in `api_keys`, are shown on
  `/developers` and `/account/security`, and are issued afresh, at random, every time a lab is launched.
* **API console** (`/developers/console`): method, path, headers and body, sent with the session from the browser to
  same-origin paths only; a body whose Content-Type names `charset=utf-16` is sent as UTF-16LE with a byte order
  mark. The regression tests use it for requests the validator's steps cannot express.

Cross-cutting behaviour: scrypt password hashes, `HttpOnly; SameSite=Lax` session cookies, synchroniser-token
CSRF protection on every state-changing request, role checks (`member`, `agent`, `admin`), and ordinary
security headers (`nosniff`, `Referrer-Policy`, `X-Frame-Options`). NexaConnect sends no global
Content-Security-Policy, so that each secure implementation demonstrates its own fix; only the public status page
(`/status`, `script-src 'self'`) and file downloads (`sandbox`) send their own. See
[remediation.md](remediation.md#content-security-policy-and-trusted-types) for CSP as defence in depth.

### Lab switching

`src/lib/labs.js` holds the runtime lab state `{ activeLab, profile, instanceId }`. Server code calls
`isVulnerable('<lab-id>')`, which is true only when the profile is `vulnerable` and the active lab is that lab.
Every lab's code is marked with region comments:

```js
// #region lab:reflected-search
if (isVulnerable('reflected-search')) { /* vulnerable */ } else { /* secure */ }
// #endregion lab:reflected-search
```

The dashboard extracts these regions to show the vulnerable and secure implementations side by side.

**Client-side labs** cannot use a runtime flag without leaking hints into the browser. `scripts/build-client.mjs`
builds one bundle variant per client-side lab (plus `secure` and `sandbox`) with esbuild, replacing `LAB.<flag>`
with `true` or `false` and removing the dead branch. The server serves the variant for the active lab under the
stable URL `/assets/app.js`, so page source never reveals which lab is running and contains only the active
code path. Bundles are minified for syntax only, so they stay readable for DOM XSS analysis, and no source
maps are shipped.

Launching or resetting a lab (`POST /control/activate`) always:

1. sets the active lab and profile;
2. deletes and recreates the SQLite database from `db/schema.sql` and `db/seed.sql`, which revokes every session;
3. rotates the `instanceId`, which the page script compares with `localStorage` to clear stale `nc.*` keys
   (for example the help center's search history).

### Database schema

SQLite, rebuilt per lab from `services/app/db/schema.sql` and `services/app/db/seed.sql` (synthetic data:
14 people, 5 teams, 9 projects, tickets, threads, messages, files, integrations, reviews and 12 weeks of
metrics). Main tables:

| Table | Key columns | Notes |
|---|---|---|
| `users` | handle, email, password_hash, full_name, job_title, department, role, bio, website, banner_url, email_signature, status_text | roles: member, agent, admin |
| `sessions` | id, user_id, csrf_token, expires_at | cookie `nc_session` (HttpOnly) |
| `teams`, `team_members` | slug, name, description, color / role (lead, member) | |
| `announcements` | team_id, author_id, title, body_html, pinned | filtered rich text |
| `projects`, `project_members`, `tasks` | code (P-1042), name, status, priority, progress, description_html | |
| `comments` | project_id, author_id, body | plain text |
| `project_docs` | project_id, title, body_html | sanitised rich text |
| `threads`, `posts` | category, title / body_html | posts sanitised in the browser |
| `tickets`, `ticket_replies` | number (NC-4815), subject, description, reference, status / internal | |
| `conversations`, `conversation_members`, `messages` | kind (direct, group) / body (Markdown) | |
| `notifications` | user_id, actor_id, kind, title, excerpt, link | excerpt is plain text |
| `files` | public_id, folder, name, mime_type, content (BLOB) | 512 KB upload limit |
| `activity` | actor_id, verb, target_type, summary_html | pre-rendered summaries |
| `integrations`, `reviews` | slug, name / rating, headline, body | |
| `generated_reports` | kind, title, html, generated_by | stored admin reports |
| `help_articles`, `metrics_weekly`, `audit_log` | | |
| `api_keys` | user_id, token, last_used_at | personal API keys, reissued at every reset |
| `task_comments` | task_id, author_id, body, client | plain text; `client` records web, api-v2 or api-v1 |
| `project_updates` | project_id, status, body_html | rich-text status updates from the API |
| `task_reports` | title, html, row_count, generated_by | stored weekly task reports |
| `profile_links` | user_id, position, link_json | links shown on the profile card |
| `directory_notes`, `partner_contacts`, `profile_cards` | note / name, extensions_json / headline, office, card_html | from DirectorySync |
| `calendar_events`, `event_attendees` | uid, subject, starts_at, meeting_url, description_html, binding | from CalendarSync |
| `sync_failures`, `sync_reports` | service, operation, username, reason / html | failed WS-Security sign-ins and the reports built from them |
| `kudos`, `standups`, `standup_digests` | from_id, to_id, message, message_html, theme, card_html / yesterday, today, blockers, notes_html / html | from GraphQL; digests are stored admin reports |
| `releases`, `incidents`, `reliability_reports` | version, title, notes / title, component, severity, update_html, postmortem_html, status / html | from the REST API's newer endpoints |
| `bookmarks`, `task_views`, `task_view_shares`, `handbook_revisions` | title, url / name, columns_json, status_filter / body_html, published_at | from the REST API (internal API for task views) |
| `contact_imports`, `contact_import_rows`, `api_errors` | rows_total, imported, rejected / name, company, email, phone / ref, method, path, status, client_name, ticket_number | CSV imports; logged API errors (`API-…` references) |
| `partner_tickets`, `partner_replies`, `partner_ticket_shares`, `report_schedules` | partner, subject, description / author, body, signature_html / name, recipients, cron | from HelpdeskSync and ReportingService |
| `meetings`, `meeting_attendees`, `meeting_minutes`, `contacts`, `contact_shares`, `expense_claims` | title, room, starts_at, agenda_html, minutes_id / html / full_name, organisation, source / merchant, amount_cents, status | from DocumentExchange (and REST for minutes), ContactExchange and ExpenseSync |
| `shoutouts`, `shoutout_imports`, `channels`, `spotlight_posts`, `member_skills`, `drafts` | text, import_id, posted_on / status, approved_by / slug, topic / slug, title, body_json / skills_json / title, body_html | from GraphQL |
| `nominations`, `recognition_reports`, `people_exports` | nominee_id, citation, citation_html, status / html / html | GraphQL nominations; stored admin reports |
| `graphql_traces`, `client_error_reports` | field, message / trace_id, note, escalated_at | GraphQL errors with a trace id (`GQL-…`) and the reports filed for them |

`users` also holds `availability_state`, `availability_until` and `availability_note` (set through the REST
API), and `tasks` holds `labels` (a JSON array) and `created_by`.

## XSS Academy (services/dashboard)

A small Express server and a framework-free single-page interface. It reads `labs/*/lab-manifest.yaml`,
stores progress in `/data/progress.json` (a named Docker volume), calls the app's control API to launch, reset
and stop labs, and calls the validator to run victim simulations. Hints and walkthroughs are revealed
progressively and tracked. On Very Hard and Insane labs the lab page keeps the vulnerable input, request, sink,
data flow, source excerpts and manifest back until the lab is solved or its walkthrough is opened
(`detailsRevealed()`). Markdown from manifests is rendered with *marked* and sanitised with *sanitize-html*. Every dynamic value (including console output captured from the victim's browser) is
inserted with `textContent`, and the dashboard sends a strict CSP. See [security-model.md](security-model.md).

The dashboard uses the shared academy layout: `public/styles.css` is the shared `academy.css` (all colours are
tokens, with a light and a dark set) and `public/theme.js` is loaded in `<head>` before the stylesheet as a plain
same-origin script. The theme toggle is the last item in the topbar's `div.env`, outside the `#env-status`
element that `app.js` re-renders. The page follows the OS colour scheme until the learner clicks the toggle;
the choice is kept in `localStorage` (`academy-theme`). Markup and scripts carry no raw colours (the progress
ring uses the `ring-track` and `ring-fill` classes).

A lab's page is its own document, `/labs/<lab-id>` (old `#/labs/<lab-id>` links redirect there), so that the
solve-notification script on it carries `data-lab`. Labs, Progress and Accounts stay hash routes.

### Solve notification (`/__solve/`)

When the victim run solves a lab, the learner is told at once: in the academy always (toast, a banner on that
lab's page, the tab title, desktop alerts once allowed), and inside NexaConnect behind an **On | Off** switch that
starts On. NexaConnect shows a **Solve messages On | Off** pill only on its first launch in a browser, on every
page of the tab that first opens it (`notify.js` remembers the launch in `localStorage` and marks that tab in
`sessionStorage`). Picking On or Off in the pill sets the switch and removes the pill, and `notify.js` clears
that tab's `sessionStorage` mark, so it does not come back on the tab's other pages or reloads; after that the
switch is the academy's. The shared files `services/dashboard/solve/notify.js`,
`notify-worker.js` and `notify.css` are copied unchanged from the range template and served as `/__solve/…`
with `Cache-Control: max-age=3600`.
`src/solve.js` implements the contract:

| Request | Answer |
|---|---|
| `GET /__solve/notify.js`, `notify-worker.js`, `notify.css` | the shared files |
| `GET /__solve/settings` | `{"in_app": true}` or `false` |
| `POST /__solve/settings` (JSON `{"in_app": false}`) | `204`; another content type `415`, a body without a boolean `400` |
| `GET /__solve/events` | an event stream: `settings` on connect, then the replay, then live `solved` and `settings` events and a keepalive every 15 s |

* **Announcing, not deciding.** A solve is recorded only where it always was: `POST /api/labs/:id/verify`
  when the validator reports one on the vulnerable build. Nothing else (no timer) records solves.
* **Store.** The switch (`solve-settings.json`) and each lab's latest solve (`solves.json`: generation, title,
  `solved_at` and the NexaConnect instance id it happened in) sit next to `progress.json` on the progress
  volume. They survive `stop`, `up` and every reset; `down` removes them (switch back to On, generations start
  again). Streams read the files about once a second, so an academy process sharing the volume hears a solve
  or switch change made through another.
* **Generations.** NexaConnect's instance id changes on every launch or reset. The first solve of a lab in a
  new instance is a new generation and is announced; checking again in the same instance announces nothing.
* **Replay.** On connect, each lab's latest solve of the last 10 minutes is sent again, oldest first, only if it
  happened in NexaConnect's current instance (a launch or reset has not undone it), with the same `solved_at`.
* **`academy_url`** follows the address the page was opened on (`localhost`, `127.0.0.1` or the address given to
  `up`), on the academy's port.
* `/__solve/` sits before the academy's same-origin checks: no token, no cookie, no CORS headers. JSON-only
  `POST` keeps a plain form on another site from flipping the switch.

The gateway proxies the app origin's `/__solve/` to the academy (`location ^~ /__solve/`, plus
`location = /__solve/events` capped at 20 streams per client, unbuffered) and adds
`<script src="/__solve/notify.js" data-surface="app" defer></script>` before the first `</body>` of every HTML
response from the app, except HTML sent as a download (`Content-Disposition: attachment`). JSON, scripts and
other responses, and every header (the Content-Security-Policy included), pass unchanged; the app's code is
not touched. The validator's victim browser reaches the app directly as `http://nexaconnect:3000`, never
through the gateway, so it never loads the script and its verdicts cannot change.

## Validator (services/validator)

`src/runner.js` drives Chromium through Playwright.

* **Isolation:** one browser process, a brand-new `BrowserContext` per run (fresh cookies, storage, cache;
  service workers blocked; downloads disabled).
* **Network policy:** `context.route('**/*')` lets requests to the app origin (`http://nexaconnect:3000`, a network alias of the `app` service — see below) through and
  aborts everything else: external hosts, the dashboard, the control API, the validator itself.
* **Delivered links:** a trainee's URL must use a NexaConnect public origin (`http://localhost:8280`,
  `http://127.0.0.1:8280`, or the bound address when the range runs on a LAN address; compose passes all of
  them in `PUBLIC_APP_ORIGINS`) and match the lab's `url_pattern`. It is then mapped to the internal origin,
  keeping path, query and fragment.
* **Victim behaviour:** `completion.victim_steps` in the manifest, a small step language — `login`, `goto`,
  `click`, `clickAndWait`, `hover`, `fill`, `select`, `waitFor`, `wait`, `upload`, `post` (raw form
  submission with the page's CSRF token) and `api` (JSON request).
* **Execution marker:** a `dialog` event (`alert`, `confirm`, `prompt`). The page URL at that moment must be
  on the app origin and match `completion.route_pattern`. Dialogs are dismissed immediately.
* **Evidence:** dialogs, console messages, uncaught page errors, blocked requests and a step log are returned to
  the dashboard.

`POST /runs { labId, deliveredUrl }` runs a lab's victim simulation; runs are serialised.

### Regression tests

`services/validator/tests/labs.spec.js` generates two tests per manifest:

* `@vulnerable` — activate the lab, run `regression.attacker_steps` as the attacker (or use `regression.deliver`),
  run the victim simulation, and expect a dialog on the lab route.
* `@secure` — activate the lab with the secure profile, run the same exploit (server-side rejection is
  accepted), and expect **no** dialog at all.

`tests/dashboard.spec.js` (`@dashboard`) checks that the dashboard loads `theme.js` before the stylesheet, that the
theme toggle survives route changes, status refreshes and reloads without CSP errors, and that the Labs, lab and
Progress pages have no light patches or horizontal scroll in the dark theme.

The `@dashboard` API-labs test checks the API category chips and their counts, the technique badge after the
category badge on every API lab card and lab page, the API type and entry point on the lab page, and that the
totals, category and difficulty counts include every lab.

Two more `@dashboard` tests cover the Very Hard and Insane levels: the five levels in order in the difficulty bars and
the difficulty filter, the `b-very-hard` and `b-insane` badge colours in both themes, and that a hard lab keeps its
vulnerable input, request, sink, data flow, source excerpts and manifest back until it is solved or its walkthrough
is opened (`detailsRevealed()` in `services/dashboard/src/server.js`).

`tests/app.spec.js` checks that every main page loads for each role without script errors or dialogs and
without training wording, and exercises the ticket and messaging workflows.

`tests/solve.spec.js` (`@solve`) covers the solve notification: the academy's toast, banner and switch; the app's
pill on every page of the tab that first opens NexaConnect in a fresh browser and in no tab opened after it, where
a solve with the switch On still shows the toast and the banner; picking Off in the pill turning the switch Off and
removing the pill for good in that tab (reloads and other pages included); picking On in it removing the pill too,
with a solve then still showing the toast and the banner; a solve
reaching `/__solve/events` with no academy page open, with every field and `academy_url` on the requested
address; replays (identical, current generation only, nothing after a reset); a solve and a switch change
crossing between two academy processes on one volume; the shared files byte for byte on both origins; 16
open streams not starving the academy or the app; the gateway's tag on HTML only with headers unchanged; and,
with the switch On, one lab of every category still solved on the vulnerable build and not on the secure one,
with the victim browser never requesting `/__solve/`. `./nexaconnect test` runs it against two throwaway
academy containers on a throwaway volume and a throwaway gateway (the range's image and `nginx.conf`, no
published ports) on its own internal network, where `dashboard` is the first throwaway academy and
`nexaconnect` a TCP relay to the range's app; the tests reach that gateway through the same relay. So the
learner's progress and switch are not touched; the run only turns the range's switch On if it was Off (then
back).
`tests/test_solve_store.py` and `tests/test_gateway_solve.py` (host, real Docker) cover the switch's store and
restart, and the gateway rules on the real `nginx.conf` against a stand-in upstream (HTML downloads, path
pass-through, the per-client stream cap). Run everything with `./nexaconnect test`.

## Lab manifest format

```yaml
id: reflected-search                 # lab identifier (matches the directory)
order: 1
title: Reflected XSS in global search
category: reflected                  # reflected | stored | dom | context | filter-bypass | mutation | second-order | framework
                                     # | rest-api | soap-api | graphql-api (API labs)
difficulty: beginner                 # beginner | intermediate | advanced | very-hard | insane
technique: stored                    # API labs only: the XSS category the lab teaches (one of the eight above)
api: rest                            # API labs only: rest | soap | graphql
api_entry: { type, endpoint, docs }  # API labs only: the entry point the lab page names
summary: …
description: |                       # scenario (Markdown)
application: { feature, route, method }
vulnerable_input: { source, name }   # vulnerable parameter or data source
output_context: …
sink: …
cwe: { primary: CWE-79, related: [{ id, name }] }
learning_objectives: […]
prerequisites: […]
accounts: { attacker, victim }
completion:
  condition: …                       # human-readable completion condition
  marker: dialog
  delivery: url | stored
  victim: priya.shah
  url_pattern: ^/search$             # url delivery only
  route_pattern: ^/search$           # where the dialog must fire
  victim_steps: [ … ]
reset: { procedure, control_api }
implementation:                      # vulnerable + secure implementation references
  files: […]
  region: lab:reflected-search
  vulnerable: …
  secure: …
  secure_reference: …
  data_flow: […]                     # source-to-sink
  root_cause: …
  remediation: …
hints: […]
solution: { payload, walkthrough }   # Very Hard and Insane walkthroughs end with a complete solution script
regression: { deliver: …, attacker_steps: […] }
```

### Why the browser uses `http://nexaconnect:3000`

Inside the lab network the app service is also reachable by its Compose service name, `app`. Chromium must not
use that name: `.app` is a top-level domain on Chromium's **HSTS preload list**, so `http://app:3000` is
upgraded to `https://` and fails with `ERR_SSL_PROTOCOL_ERROR`. The app container therefore has the network
alias `nexaconnect`, which the gateway and the validator use. This is also why `document.domain` reads
`nexaconnect` in validator runs and `localhost` in your own browser — both are the same application.
