# Troubleshooting

## Startup

| Symptom | Cause and fix |
|---|---|
| `./nexaconnect up` says *port is already allocated* | Something else uses 8280 or 8290. Set `APP_PORT`/`DASHBOARD_PORT` in `.env` and run `./nexaconnect up` again. |
| *Services did not become ready* | Check `./nexaconnect logs app` and `./nexaconnect logs dashboard`. The first build needs internet access to download base images and npm packages. |
| `permission denied: ./nexaconnect` | `chmod +x nexaconnect`, or run `bash nexaconnect up`. |
| Docker on Windows | Use WSL 2 and run the commands inside your Linux distribution. |
| `docker compose` not found | Install Docker Compose v2 (the `docker compose` plugin, not the old `docker-compose` binary). |

## Dashboard

| Symptom | Cause and fix |
|---|---|
| Header shows *NexaConnect unreachable* or *Validator unreachable* | A container is unhealthy: `./nexaconnect status`, then `./nexaconnect logs <service>`. |
| *This lab is not running. Launch it first* | Another lab (or none) is active in NexaConnect. Select **Launch lab**; this also resets the database. |
| *Links must point at NexaConnect* | Delivered links must start with one of the origins the message lists: `http://localhost:8280`, `http://127.0.0.1:8280` or, on a LAN address, `http://<address>:8280` (or your configured `APP_PORT`). External URLs are never visited. |
| Another machine cannot reach the range | It runs on `127.0.0.1` by default. Start it with `./nexaconnect up <this machine's LAN address>` (trusted, isolated networks only) and allow ports 8280 and 8290 through the firewall. `./nexaconnect status` shows the URLs in use. |
| *Refusing '…'* from `./nexaconnect up` | The address must be an IPv4 address of this machine (`ip -4 -o addr show`); `0.0.0.0`, hostnames and other addresses are refused. Nothing was started or changed. |
| *For this lab the victim only follows links to …* | The link targets a different feature from the lab's route. |
| *No script execution observed* | The payload did not run in the victim's session, or ran on another page. Open the result's *Console* and *Page errors* sections: syntax errors from broken-out JavaScript appear there. |
| *Script ran, but not where the lab expects* | A dialog fired on a different route (for example on your own page before the victim's step). Make the payload execute on the lab's route. |
| I solved the lab in my browser but verification fails | Stored payloads must exist in the **current** lab instance. Relaunching or resetting wipes them; repeat the exploit after the last launch. |
| Patched build shows "no execution" immediately | Launching the patched build resets the database. Repeat your exploit first, then run the check. |
| `document.domain` is `nexaconnect` in the result | Expected: the victim browser reaches the app through the internal hostname `nexaconnect` (see architecture.md). |
| No "Congratulations" banner in NexaConnect | **Solve message in NexaConnect** (academy lab page, Progress page) is Off. A solve while Off never pops up later; the academy always shows it. |
| No **Solve messages** pill in NexaConnect | Expected after the first launch: the pill shows only in the browser tab that first opened NexaConnect (on all its pages), and goes for good in that tab once you pick On or Off in it. Use **Solve message in NexaConnect** on the academy's lab or Progress page. In a browser that blocks site storage the pill shows every time. |
| A solve is not shown again after a reset | Expected: a launch or reset undoes the earlier solve, so pages opened afterwards are not told about it. Solve the lab again. |
| `/__solve/…` requests in your proxy history | They come from the training side (the solve messages), not from NexaConnect. Leave them out of scope. |
| *Desktop alerts need 127.0.0.1* | Browsers allow desktop notifications only on `http://127.0.0.1` (and `localhost`). Open the academy there to allow them. |

## NexaConnect

| Symptom | Cause and fix |
|---|---|
| Signed out unexpectedly | Launching or resetting a lab revokes all sessions. Sign in again. |
| Old help-centre search history disappeared | The workspace instance id changes on every launch, and the app clears `nc.*` keys in `localStorage`. |
| `<script>alert(1)</script>` does nothing | Correct for labs whose sink is `innerHTML`, `insertAdjacentHTML` or `outerHTML`: inserted script elements never run. Use an event handler. |
| Agent console or admin pages return 403 | They are for `marcus.oyelaran` (agent) and `dana.whitfield` (admin). Your account is a member. |
| An editor strips my markup | Switch the editor to **`</> HTML`** mode before typing raw HTML. Toggling back to visual mode sanitises the content in your browser. |
| Form refuses my ticket reference | That is the client-side validation the lab asks you to bypass (send the request directly). |

## API labs, Very Hard and Insane

| Symptom | Cause and fix |
|---|---|
| The lab page says the vulnerable input is *Not shown at this level* | Expected on Very Hard and Insane labs: the input, sink, data flow, source excerpts and manifest appear once you solve the lab or open the solution walkthrough. Hints are behind the hint button as on every level. |
| An API request answers `401` after a launch or reset | API keys are issued afresh for every account at every lab launch or reset. Copy the new key from **Developers** or **Account → Security**. |
| An API request answers `403` with `request_blocked` (REST) or `REQUEST_BLOCKED` (GraphQL) and a reference | The edge rules in front of some newer endpoints refused it. The answer never says which rule matched. |
| GraphQL answers `Too many requests. Try again in a minute.` (`RATE_LIMITED`) | Shout-out checks are limited to 20 requests a minute per account. Launching or resetting the lab starts a fresh count. |
| A SOAP request answers HTTP `500` or `400` with a `Fault` | That is how SOAP reports errors: SOAP 1.1 faults use 500, SOAP 1.2 client faults 400. Read the `faultstring` (1.1) or `Reason` (1.2). |
| A solution script cannot reach the range | Pass the URLs in use: `--app http://localhost:8280 --academy http://localhost:8290` (or your ports, or the LAN address). The script launches the lab itself, which resets the database, so it does not depend on earlier attempts. |

## Regression tests

| Symptom | Cause and fix |
|---|---|
| `ERR_SSL_PROTOCOL_ERROR` for `http://app:3000` | Chromium upgrades `.app` hosts to HTTPS (HSTS preload). The validator must use `APP_ORIGIN=http://nexaconnect:3000` (the default in docker-compose.yml). |
| Reports folder empty | Passing `--reporter=…` to `./nexaconnect test` replaces the configured JSON/HTML reporters. Run without it to get `reports/`. |
| Tests fail after editing code | Rebuild the images: `./nexaconnect up` rebuilds before starting. The browser bundles are rebuilt inside the app image. |
| Running tests outside Docker | Start the app locally and run `APP_ORIGIN=http://127.0.0.1:3000 CONTROL_URL=http://127.0.0.1:9100 npx playwright test` in `services/validator` (set `CHROMIUM_PATH` if the matching Playwright browser is not installed). |

## Reset everything

```bash
./nexaconnect reset         # stop all labs: secure profile, fresh database
./nexaconnect down          # remove containers, networks, the progress volume and lab images
./nexaconnect up            # start again from scratch
```

Dashboard progress can also be cleared from **Progress → Reset all progress**.
