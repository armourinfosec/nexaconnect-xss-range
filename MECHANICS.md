# Numbers that shape the lab

NexaConnect XSS Range is a training platform, not a game. This sheet lists the values that decide how it
behaves. `mechanics.json` holds the same values, and each one gives the file it comes from. None are estimated.

## Labs

| Value | Amount | Source |
|---|---|---|
| Labs | 80 | `labs/*/lab-manifest.yaml` |
| Reflected / stored / DOM / context | 6 / 4 / 5 / 4 | manifest `category` |
| Filter bypass / mutation / second-order / framework | 4 / 2 / 2 / 4 | manifest `category` |
| REST API / SOAP API / GraphQL API | 17 / 16 / 16 (each also has a `technique`, one of the eight categories above) | manifest `category`, `technique` |
| Beginner / intermediate / advanced / very hard / insane | 12 / 27 / 17 / 12 / 12 | manifest `difficulty` |
| Very Hard and Insane lab details (input, sink, data flow, code, manifest) | shown once the lab is solved or its walkthrough is opened | `services/dashboard/src/server.js` (detailsRevealed) |
| Labs active at once | 1 (all other features run their secure code) | `services/app/src/lib/labs.js` |

## Validation

| Value | Amount | Source |
|---|---|---|
| Completion marker | `alert()`/`confirm()`/`prompt()` dialog on the app origin, on the lab route | `services/validator/src/runner.js` |
| Victim run timeout | 45 000 ms | `services/validator/src/config.js` |
| Step timeout | 10 000 ms | `services/validator/src/config.js` |
| Browser context | new isolated context per run, 1366×900, service workers blocked | `services/validator/src/runner.js` |
| Regression tests | 185 (vulnerable + secure per lab, 6 workflow and branding tests, 6 dashboard tests, 2 address tests, 11 solve-notification tests) plus 39 launcher tests | `services/validator/tests`, `tests/test_*.py` |

## Environment and application

| Value | Amount | Source |
|---|---|---|
| App / dashboard ports | 8280 / 8290 on 127.0.0.1 by default, or on the address given to `./nexaconnect up <address>` (gateway container ports 8080 / 8090) | `docker-compose.yml`, `nexaconnect` |
| Internet access from the lab network | none (`internal: true`) | `docker-compose.yml` |
| Client bundle variants | 27 (secure, sandbox, 25 client-side labs) | `services/app/scripts/build-client.mjs` |
| API entry points on the app port | REST `/api/v2` (OpenAPI `/api/v2/openapi.json`), `/api/v2/internal`, `/api/v1`; SOAP `/soap/DirectorySync`, `/soap/CalendarSync`, `/soap/HelpdeskSync`, `/soap/ReportingService`, `/soap/DocumentExchange`, `/soap/StatusSync`, `/soap/ContactExchange`, `/soap/ExpenseSync` (`?wsdl`); GraphQL `/graphql` (introspection; explorer in a browser) | `services/app/src/api/rest.js`, `services/app/src/routes/soap.js`, `services/app/src/routes/graphql.js` |
| SOAP request limit | 200 KB (DocumentExchange 400 KB, for MTOM attachments); DOCTYPE refused (no DTDs or external entities) | `services/app/src/routes/soap.js`, `src/soap/xml.js`, `src/soap/documents.js` |
| GraphQL batch limit | 1 to 10 operations per JSON array | `services/app/src/routes/graphql.js` (MAX_BATCH) |
| GraphQL shout-out checks | 20 requests a minute per account (`lintShoutout`, `postShoutout`), counted once per operation, not per field | `services/app/src/graphql/workspace.js` (LINT_LIMIT) |
| API key | `nxk_` + 18 random bytes, reissued for every user at every lab launch or reset | `services/app/src/db/index.js` (newApiKey) |
| Session lifetime | 12 hours, HttpOnly SameSite=Lax cookie | `services/app/src/config.js`, `src/lib/auth.js` |
| Upload limit | 512 KB | `services/app/src/config.js` |
| Seed data | 14 people, 5 teams, 9 projects | `services/app/db/seed.sql` |

## Solve notification

| Value | Amount | Source |
|---|---|---|
| Solve messages in NexaConnect | On at start (and after `down`) | `services/dashboard/src/solve.js` |
| Solve messages pill in NexaConnect | first launch only: every page of the browser tab that first opens the app, until the learner picks On or Off in it | `services/dashboard/solve/notify.js` |
| Replay window | 10 minutes, each lab's latest solve in NexaConnect's current instance only | `services/dashboard/src/solve.js` |
| Store look per open stream | every 1 s | `services/dashboard/src/solve.js` |
| Keepalive | every 15 s | `services/dashboard/src/solve.js` |
| Toast | about 10 s, at most 4 at once | `services/dashboard/solve/notify.js` |
| Event streams per client at the gateway | 20 | `services/gateway/nginx.conf` |
| Shared files cached | 3600 s | `services/dashboard/src/solve.js` |
