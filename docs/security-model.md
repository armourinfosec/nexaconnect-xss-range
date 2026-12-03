# Security model

NexaConnect is **intentionally vulnerable**. This page describes how the environment contains that risk, how
validation stays safe, and what the limits are.

## Threat model

| Asset at risk | Protection |
|---|---|
| Your machine and network | Nothing listens beyond `127.0.0.1` unless you start the range on a LAN address for a trusted lab network (`./nexaconnect up <address>`); app, dashboard and validator have no network route out |
| Your real accounts and data | Only synthetic accounts and data; the app never contacts external services |
| The training dashboard and your progress | Separate origin, strict CSP, Origin + JSON checks, never renders untrusted HTML |
| Lab integrity (solving labs without exploiting them) | Completion requires real execution observed in Chromium for the victim, on the lab route |

Out of scope: protecting against a malicious *operator* of the environment, or running NexaConnect for multiple
untrusted users. The lab is single-trainee and local.

## Network isolation

* `labnet` is a Docker `internal: true` network: the `app`, `dashboard` and `validator` containers have no default
  gateway and cannot reach the internet, the host or the local LAN. Verified: outbound requests fail with
  `EAI_AGAIN` (app) and `ENETUNREACH` (validator).
* Only `gateway` (nginx) is also on the `edge` bridge network, and Docker publishes its ports on
  `${BIND_ADDRESS:-127.0.0.1}`. `./nexaconnect up <address>` sets `BIND_ADDRESS` for that run only (never in
  `.env`), accepts only an IPv4 address of this machine (`0.0.0.0` and hostnames are refused) and warns that
  every machine that can reach the address can then reach the vulnerable range.
* The gateway proxies only NexaConnect (`<bound address>:8280` → `app:3000`) and the dashboard (`<bound address>:8290` → `dashboard:4000`). The
  app's lab-control port (9100) and the validator (7000) are reachable only inside `labnet`.
* Solve notification: on the app's address the gateway also proxies `/__solve/` to the dashboard and adds one
  same-origin `<script src="/__solve/notify.js">` tag to the app's HTML pages (not to downloads, JSON or other
  responses). It changes no header, so the app's Content-Security-Policy and its absence on most pages are
  exactly as before. `/__solve/` needs no login because it changes nothing but these messages; its only write,
  the On | Off switch, accepts JSON only, so a plain form on another site cannot change it. Event streams are
  capped at 20 per client. The victim browser never goes through the gateway and never loads the script.
* All containers drop every Linux capability (nginx adds back `CHOWN`, `SETUID`, `SETGID`), run with
  `no-new-privileges`, run as non-root users (except the nginx master process), and app, dashboard and gateway use
  read-only root filesystems with tmpfs scratch space. The app's database lives on a tmpfs.

## Lab control

The app's control API (`/control/activate`, `/control/reset`, `/control/state`) requires a shared token in the
`X-Lab-Control-Token` header (random per installation, stored in `.env`). Because the token is a custom header,
a browser cannot send it cross-origin without a CORS preflight, which the control API never answers. The API is
also on a port the gateway does not publish, and the validator's browser blocks every request outside the app
origin.

## Safe validation

| Requirement | How it is met |
|---|---|
| Local training origin | The victim browser only loads `http://nexaconnect:3000` (the app inside `labnet`). Trainee links must use a published origin (`http://localhost:8280`, `http://127.0.0.1:8280` or the address the range is bound to) and are mapped to it. |
| No cookies or credentials transmitted | Validation never reads or exports cookies; the session cookie is `HttpOnly`; the only signal used is the dialog event. Network access outside the app origin is aborted, so even a payload that tries to send data out cannot. The dialog's text is shown in the result: in Insane labs it is the anti-forgery token of the victim's lab-only session, which every launch or reset revokes. |
| No external callbacks | No exploit server or callback host exists. `context.route('**/*')` aborts all other origins, and `labnet` has no egress anyway. |
| No host files or local services | `file:`, `data:`-navigations, other ports and hosts are blocked by the route filter. The browser runs inside the validator container, not on your host. |
| No destructive actions | Victim steps are fixed per lab in the manifest (sign in, open a page or the delivered link, click, wait). Each run uses a fresh browser context, and lab launches rebuild the database. |
| Harmless execution marker | `alert()`/`confirm()`/`prompt()` observed as a Playwright `dialog` event, then dismissed. |
| Real browser execution, not string matching | The validator never looks at your payload. A lab is solved only if Chromium opens a dialog on the app origin while the victim is on the lab route (`completion.route_pattern`). |
| Isolation between labs | One lab at a time; each launch resets the database, revokes sessions and rotates the instance id (clearing `nc.*` browser storage); every validator run uses a new browser context with service workers blocked. Only the active lab's vulnerable code is enabled. |

## Dashboard hardening

The dashboard is a different **origin** from NexaConnect but the same **site** (both are `localhost`; ports do
not create a site boundary, and cookies are not isolated by port). Therefore:

* the dashboard sets no cookies at all;
* every state-changing API request must carry an `Origin` header matching the dashboard origin **and** use
  `Content-Type: application/json`. Requests from any other origin — including a payload running on
  `localhost:8280` — get `403`; same-origin requests that are not JSON get `415`;
* it sends `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; …; frame-ancestors 'none'`,
  `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin` and `Referrer-Policy: no-referrer`;
* all dynamic values, including console output and dialog messages captured from the victim's browser
  (attacker-controlled), are inserted with `textContent`. Only Markdown from the bundled manifests is inserted as
  HTML, after `sanitize-html`.

## Secrets and data

* All 14 accounts, the Halcyon Logistics company, people, tickets and files are fictional. E-mail addresses use
  the reserved `.test` TLD and web addresses the reserved `.example` TLD.
* `LAB_ACCOUNT_PASSWORD` and `LAB_CONTROL_TOKEN` are lab-only values; never reuse real passwords.

## Known limitations

* **Single trainee.** One lab is active at a time and progress is stored per installation.
* **Browser coverage.** Validation uses Chromium only. Some payloads (particularly mutation XSS and parser
  quirks) behave differently in Firefox or Safari.
* **Victim realism.** Victims follow scripted steps (they always click the link you deliver). This mirrors
  common training platforms but simplifies real user behaviour.
* **No global CSP in NexaConnect.** Deliberate, so fixes are judged on their own. The public status page
  (`/status`) and file downloads send their own policy; see
  [remediation.md](remediation.md#content-security-policy-and-trusted-types).
* **Sandbox mode.** `profile: vulnerable` with `labId: "sandbox"` (control API only) enables every vulnerable path
  at once for free exploration. Labs cannot be solved in sandbox mode.
* **Not for deployment.** Do not run NexaConnect on shared hosts, behind a public reverse proxy, or with
  `BIND_ADDRESS=0.0.0.0`. A LAN address (`./nexaconnect up <address>`) is for a trusted, isolated lab network only.
* **Dashboard origins on a LAN address.** The dashboard's same-origin check allows exactly `localhost`,
  `127.0.0.1` and the bound address on the dashboard port; it never trusts the request's `Host` header, so
  DNS rebinding cannot pass it.
