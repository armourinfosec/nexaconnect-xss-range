# Installation

> NexaConnect is **intentionally vulnerable**. Install it only on a machine you control, keep the default
> `127.0.0.1` binding unless you need another machine on a trusted lab network to reach it (see
> [Reaching the range from another machine](#reaching-the-range-from-another-machine)), and remove it with
> `./nexaconnect down` when you are finished.

## Requirements

| Requirement | Notes |
|---|---|
| Docker Engine 24+ with Docker Compose v2 | Docker Desktop on macOS/Windows or Docker Engine on Linux |
| About 3 GB of disk space | The validator image is based on the official Playwright image (Chromium included) |
| Free ports 8280 and 8290 on 127.0.0.1 | Change them in `.env` if needed. The defaults avoid 8080, where Burp Suite's proxy listens. |
| bash and curl | Used by the `nexaconnect` helper (on Windows use WSL 2 or Git Bash) |
| Optional: Node.js 24+, Python 3 | Only for `python3 main.py --screenshot/--self-test` and running services without Docker |

The first build downloads `node:24-bookworm-slim`, `mcr.microsoft.com/playwright:v1.65.1-noble` and
`nginx:1.27-alpine`, and the npm packages pinned in each service's `package-lock.json`. After that the lab
runs completely offline: the lab network has no route to the internet.

## Start

```bash
./nexaconnect up
```

The script:

1. creates `.env` from `.env.example` with a random `LAB_CONTROL_TOKEN` (first run only);
2. builds the `app`, `dashboard` and `validator` images and starts the four services;
3. waits until NexaConnect and the dashboard answer, then prints the URLs.

| URL | Service |
|---|---|
| <http://localhost:8290> | XSS Academy training dashboard — start here |
| <http://localhost:8280> | NexaConnect (sign in as `alex.rivera` / `nexa-lab-2026`) |

`python3 main.py` does the same and then opens the dashboard in your browser.

## Reaching the range from another machine

The range runs on `127.0.0.1` by default. To reach the range from another machine on a **trusted, isolated lab network**, start it on this machine's
LAN address instead (for this run only; nothing is written to `.env`):

```bash
./nexaconnect up 192.168.1.7   # NexaConnect on http://192.168.1.7:8280, XSS Academy on http://192.168.1.7:8290
./nexaconnect up               # back to 127.0.0.1
```

> **⚠️ Warning:** on a LAN address the intentionally vulnerable range is reachable by every machine that can
> reach that address. Use it only on a trusted, isolated network, never on a shared or public one. The address
> must belong to this machine; `0.0.0.0`, hostnames and other addresses are refused.

`./nexaconnect status`, `reset` and `test` read the address from the running containers and keep the range
on it. The dashboard links to NexaConnect on the host you opened it with, and the victim simulation accepts
delivered links on `localhost`, `127.0.0.1` and the bound address, so every lab is solvable from the other
machine. Allow ports 8280 and 8290 through this machine's firewall if it filters them.

## Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `BIND_ADDRESS` | `127.0.0.1` | Keep `127.0.0.1`. To publish on a LAN address use `./nexaconnect up <address>`, which sets it for that run only and never writes it here. |
| `APP_PORT` | `8280` | NexaConnect port on the host |
| `DASHBOARD_PORT` | `8290` | Dashboard port on the host |
| `LAB_CONTROL_TOKEN` | random | Shared secret for the app's internal lab-control API |
| `LAB_ACCOUNT_PASSWORD` | `nexa-lab-2026` | Password of every synthetic account |

After changing `.env`, run `./nexaconnect up` again.

## Verify the installation

```bash
./nexaconnect test
```

This first runs 39 launcher tests on the host (the `up [address]` switch: loopback by default, bad addresses
refused without starting anything, `.env` never changed, and the compose bindings; the test summary itself and
a check that every test file is part of the run; the solve-notification switch and the gateway's solve rules,
in throwaway containers), then 185 Playwright tests in the lab network (about 9 minutes): for each of the 80
labs the reference exploit must execute on the vulnerable build and must not execute on the secure build, plus
six business workflow and branding tests (NexaConnect never shows the Armour Infosec brand), six dashboard
tests (theme, branding, the API labs' badges and counts, and the Very Hard and Insane levels; `--grep @dashboard`), two address tests (`--grep @address`) and eleven
solve-notification tests (`--grep @solve`). The solve tests use two throwaway academy containers and a throwaway
gateway that publish nothing and are removed afterwards, so your progress stays as it is. Every verdict is
reached with **Solve message in NexaConnect** On: if you had switched it Off, the run turns it On and back Off
at the end. Reports are written to `reports/results.json` and `reports/html/index.html`. To run one lab:
`./nexaconnect test --grep dom-files-hash-route`.

The run ends with a summary of both suites and one total line:

```
Test summary
  Suite                         Passed  Failed  Skipped
  Launcher (unittest)               39       0        0
  Playwright (lab network)         185       0        0
TOTAL: 224 passed, 0 failed, 0 skipped
ALL TEST SUITES PASSED: every test ran and passed, nothing was skipped.
```

It exits 0 and says all suites passed only when nothing failed and nothing was skipped. Flaky tests count as
failed, and so does a suite that crashed, exited non-zero, ran no tests or whose counts cannot be read (for
example when `--reporter` replaces the JSON reporter). Without a filter, every test file on disk must have run.

For a quicker check without Docker (Node.js 24 required): `python3 main.py --self-test self-test.json`.

## Stop and remove

```bash
./nexaconnect down
```

This stops and removes the containers, both networks, the progress volume and the three lab images. Base
images (`node`, `playwright`, `nginx`) are kept; remove them with `docker image rm` if you no longer need them.
`./nexaconnect stop` only stops the containers and keeps your dashboard progress.

## Running without Docker (development)

```bash
cd services/app && npm ci && node scripts/build-client.mjs && node src/server.js        # :3000, control :9100
cd services/validator && npm ci && APP_ORIGIN=http://127.0.0.1:3000 PUBLIC_APP_ORIGINS=http://127.0.0.1:3000 node src/server.js
cd services/dashboard && npm ci && PUBLIC_APP_ORIGIN=http://127.0.0.1:3000 DASHBOARD_ORIGINS=http://127.0.0.1:4000 node src/server.js
```

All three bind to `127.0.0.1` by default. Chromium for the validator is taken from the Playwright cache, or set
`CHROMIUM_PATH`. Without Docker there is no network isolation, so prefer the Compose setup for training.
