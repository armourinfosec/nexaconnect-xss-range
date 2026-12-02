<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/brand/armour-infosec-on-dark-1200.png">
    <img src=".github/brand/armour-infosec-on-light-1200.png" alt="Armour Infosec" width="360">
  </picture>
</p>

<p align="center">
  <img src=".github/banner.png" alt="NexaConnect XSS Range — a realistic collaboration platform with 31 hands-on cross-site scripting labs (reflected, stored, DOM-based, mutation and more), each verified by real script execution in a victim's browser" width="100%">
</p>

# NexaConnect XSS Range

> **⚠️ Intentionally vulnerable security training environment.**
> NexaConnect contains deliberate cross-site scripting (XSS) vulnerabilities. Run it only on your own
> machine, keep it bound to `127.0.0.1`, use the synthetic accounts, and never expose it to a network
> or the internet.

NexaConnect XSS Range is a hands-on environment for learning to **find, exploit, understand and fix** XSS.
It has two parts:

| Part | URL | What it is |
|---|---|---|
| **NexaConnect** | <http://localhost:8280> | A realistic enterprise collaboration platform for the fictional *Halcyon Logistics* workspace: projects, teams, discussions, support desk, messaging, files, integrations, reports and an admin area. The weaknesses are part of normal workflows. The app shows no lab labels or hints. |
| **XSS Academy** | <http://localhost:8290> | The separate training dashboard (light and dark theme): lab catalog, descriptions, objectives, hints, walkthroughs, progress, launch/reset, and verification with a real headless Chromium. |

There are **31 labs** across 8 categories: reflected, stored, DOM-based, context-specific, filter and sanitizer
bypass, mutation XSS, second-order and framework-specific (React SSR/hydration, `dangerouslySetInnerHTML`,
URL handling, client-side templates). Each lab has a vulnerable implementation, a secure implementation, a
documented source-to-sink data flow, a `lab-manifest.yaml`, and an automated Playwright regression test.

## Quick start

Requirements: Docker Engine 24+ with Docker Compose v2, about 3 GB of free disk space, and ports 8280/8290 free. The lab deliberately avoids 8080, where Burp Suite's proxy listens by default.

```bash
./nexaconnect up     # build and start on 127.0.0.1 (first run downloads base images)
# open http://localhost:8290 and pick a lab
./nexaconnect down   # stop and remove containers, networks, volumes and lab images
```

The range runs on `127.0.0.1` by default. To reach the range from another machine on a **trusted, isolated lab network**, start it on this machine's
LAN address instead (for this run only; nothing is written to `.env`):

```bash
./nexaconnect up 192.168.1.7   # NexaConnect on http://192.168.1.7:8280, XSS Academy on http://192.168.1.7:8290
./nexaconnect up               # back to 127.0.0.1
```

> **⚠️ Warning:** on a LAN address the intentionally vulnerable range is reachable by every machine that can
> reach that address. Use it only on a trusted, isolated network, never on a shared or public one. The address
> must belong to this machine; `0.0.0.0`, hostnames and other addresses are refused.

Sign in to NexaConnect as **`alex.rivera`** with password **`nexa-lab-2026`**. Every synthetic account uses the
same password; see the dashboard's *Accounts* page.

## How a lab works

1. In the dashboard, open a lab and select **Launch lab**. NexaConnect rebuilds its database from the init
   scripts, signs everyone out, and enables **only that lab's vulnerable code path**. Every other feature runs its
   secure implementation, so you cannot solve one lab through another lab's bug.
2. Use NexaConnect like a normal user (with your browser's developer tools) to find and exploit the weakness.
   Make your payload call `alert()` — that is the harmless execution marker.
3. Select **Deliver link to victim** (reflected and DOM labs) or **Run victim simulation** (stored labs). The
   validator signs in as the victim — a colleague, a support agent or an administrator — in a fresh, isolated
   Chromium context, browses the feature and clicks where a real user would. The lab is solved only if Chromium
   actually opens a dialog on the NexaConnect origin, on the lab's route. Submitted payload strings are never
   matched.
4. Read the data flow, root cause, remediation and the **vulnerable vs secure source code** shown in the
   dashboard, then select **Run against the patched build** to confirm that the same exploit is neutralised.

When a lab is solved you hear about it at once: a toast and a "Congratulations, you solved the lab!" banner in
the academy, and the same inside NexaConnect while **Solve messages** is On. It starts On. The first time you
open NexaConnect in a browser, a **Solve messages On | Off** pill sits at the bottom left of every page of that
tab, so you can choose right away; once you pick On or Off in it, the pill goes and does not come back in that
tab, not even on a reload. After that NexaConnect shows no pill, and the switch is on the lab and Progress pages
of the academy. These messages never decide a solve: the victim browser reaches NexaConnect
directly and never loads them.

## Commands

| Command | Purpose |
|---|---|
| `./nexaconnect up [address]` | Build images and start all services on 127.0.0.1, or on this machine's LAN address for a trusted lab network |
| `./nexaconnect down` | **Stop and remove** containers, networks, the progress volume and the lab's images |
| `./nexaconnect reset <lab-id> [vulnerable\|secure]` | Activate a lab on a fresh database from the command line |
| `./nexaconnect reset` | Stop all labs (everything secure, fresh database) |
| `./nexaconnect test` | Run the launcher tests and the Playwright regression suite (every exploit must work on the vulnerable build and fail on the secure build), then print per-suite counts and a TOTAL line; exits 0 only with 0 failed and 0 skipped |
| `./nexaconnect test --grep reflected-search` | Run the tests for one lab |
| `./nexaconnect status` / `logs` | Container status and the URLs in use / follow logs |

`python3 main.py` also starts the environment and opens the dashboard. `python3 main.py --self-test out.json`
runs a quick local self-check (sign in, browse, solve one lab in Chromium, confirm the patched build blocks it).

## Repository layout

```
docker-compose.yml          four services on an internal network; only the gateway publishes ports
nexaconnect                 helper script (up / down / reset / test)
labs/<lab-id>/lab-manifest.yaml   one manifest per lab (31)
services/app/               NexaConnect — Node.js 24, Express 5, EJS SSR, React 19 islands, SQLite
  db/schema.sql, db/seed.sql      database initialisation scripts (synthetic data)
  src/routes, src/views           server-side features (vulnerable + secure branches per lab)
  src/client                      browser code, bundled per lab by scripts/build-client.mjs
  lab-registry.json               lab ids known to the app
services/dashboard/         XSS Academy training dashboard
  solve/                          shared solve-notification files (served as /__solve/…; copied unchanged)
services/validator/         Playwright + Chromium validator API and regression tests
services/gateway/           nginx configuration (127.0.0.1:8280 → app, 127.0.0.1:8290 → dashboard)
docs/                       documentation
```

## Documentation

- [Installation](docs/installation.md)
- [Architecture](docs/architecture.md): services, database schema, lab switching, validation
- [Lab catalog](docs/lab-catalog.md): all 31 labs with routes, contexts, sinks, CWE and walkthroughs
- [XSS fundamentals](docs/xss-fundamentals.md)
- [Browser security](docs/browser-security.md): parsing, contexts and what Chromium does and does not protect
- [Remediation](docs/remediation.md): encoding, safe DOM APIs, sanitizer configuration, CSP and Trusted Types
- [Security model](docs/security-model.md): isolation, safe validation and limitations
- [Troubleshooting](docs/troubleshooting.md)

## Scope and limitations

- Training only. The application is deliberately insecure and the synthetic data is fictional.
- Validation uses Chromium (the version pinned by the Playwright image). Some techniques, notably mutation XSS,
  depend on browser parser behaviour and may differ in other browsers.
- The environment is designed for one trainee at a time: a single lab is active in NexaConnect at once.

## License

[MIT](LICENSE) © 2026 Armour Infosec.

The Armour Infosec name and logo are trademarks of Armour Infosec and are not licensed under the MIT
licence. The fictional companies, people and data in this lab are invented for training.
