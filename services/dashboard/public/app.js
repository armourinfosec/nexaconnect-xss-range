// XSS Academy dashboard (no framework). All dynamic values are inserted as
// text; the only HTML inserted is markdown sanitised by the dashboard server.
'use strict';

const view = document.getElementById('view');
// Solve-notification controls (On | Off switch, Desktop alerts). They live in index.html so that notify.js,
// which wires them once at load, keeps handling them; pages move the same nodes in and park them again.
const solveHome = document.getElementById('solve-controls-home');
const solveNodes = solveHome ? [solveHome.querySelector('[data-solve-switch]'), solveHome.querySelector('[data-solve-desktop]')].filter(Boolean) : [];
function parkSolveControls() { if (solveHome) solveHome.append(...solveNodes); }
const envEl = document.getElementById('env-status');
const filters = { category: 'all', difficulty: 'all', status: 'all', q: '' };

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v; // CSSOM: allowed by the strict CSP
    else if (k === 'html') el.innerHTML = v; // server-sanitised markdown only
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) if (c !== undefined && c !== null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

// NexaConnect is published on the same address as this dashboard (127.0.0.1 by default, or the address given
// to `./nexaconnect up <address>`), so links to it use the host this page was opened on and the app's port.
function appOriginForThisHost(serverOrigin) {
  try {
    const url = new URL(serverOrigin);
    url.hostname = location.hostname;
    return url.origin;
  } catch {
    return serverOrigin;
  }
}

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  if (data && typeof data.appOrigin === 'string') data.appOrigin = appOriginForThisHost(data.appOrigin);
  return data;
}

function toast(text) {
  document.querySelectorAll('.toast').forEach((old) => old.remove());
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

const DIFF = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', 'very-hard': 'Very Hard', insane: 'Insane' };
// Shown in place of a hard-level lab's input, sink, data flow and source until it is solved or its walkthrough opened.
const HIDDEN_DETAIL = 'Not shown at this level until you solve the lab or open the solution walkthrough: finding it is part of the lab.';
const STATUS = { solved: 'Solved', in_progress: 'In progress', not_started: 'Not started' };

function badge(cls, text) { return h('span', { class: `badge ${cls}` }, text); }

function renderEnv(env, appOrigin, labs) {
  const app = env.app || {};
  const running = app.activeLab ? (labs?.find((l) => l.id === app.activeLab)?.title || app.activeLab) : 'no lab running';
  envEl.replaceChildren(
    h('span', { class: 'pill' }, h('span', { class: `dot ${app.reachable ? 'ok' : 'bad'}` }), app.reachable ? `NexaConnect: ${app.profile === 'secure' && app.activeLab ? 'patched build · ' : ''}${running}` : 'NexaConnect unreachable'),
    h('span', { class: 'pill' }, h('span', { class: `dot ${env.validator?.reachable ? 'ok' : 'bad'}` }), env.validator?.reachable ? 'Validator ready' : 'Validator unreachable'),
    h('a', { href: `${appOrigin}/login`, target: '_blank', rel: 'noopener noreferrer' }, 'Open NexaConnect ↗')
  );
}

function setActiveNav() {
  const route = location.hash || '#/';
  // The links point at /#/… so that leaving a lab's own page (/labs/<id>) loads the main document again.
  document.querySelectorAll('.top-links a').forEach((a) => a.classList.toggle('active', (a.hash || '#/') === route || (a.hash === '#/' && route.startsWith('#/labs'))));
}

// ---------- Catalog ----------

function progressRing(solved, total) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('class', 'ring');
  // Colours come from the stylesheet (.ring-track, .ring-fill, .ring text) so both themes apply.
  const bg = document.createElementNS(ns, 'circle');
  Object.entries({ class: 'ring-track', cx: 18, cy: 18, r: 15.9, fill: 'none', 'stroke-width': 3.2 }).forEach(([k, v]) => bg.setAttribute(k, v));
  const fg = document.createElementNS(ns, 'circle');
  const pct = total ? (solved / total) * 100 : 0;
  Object.entries({ class: 'ring-fill', cx: 18, cy: 18, r: 15.9, fill: 'none', 'stroke-width': 3.2, 'stroke-dasharray': `${pct} ${100 - pct}`, 'stroke-dashoffset': 25, 'stroke-linecap': 'round' }).forEach(([k, v]) => fg.setAttribute(k, v));
  const text = document.createElementNS(ns, 'text');
  Object.entries({ x: 18, y: 20.5, 'text-anchor': 'middle', 'font-size': 8, 'font-weight': 700 }).forEach(([k, v]) => text.setAttribute(k, v));
  text.textContent = `${Math.round(pct)}%`;
  svg.append(bg, fg, text);
  return svg;
}

function barLine(label, solved, total) {
  const bar = h('div', { class: 'bar' }, h('span'));
  bar.firstChild.style.width = `${total ? (solved / total) * 100 : 0}%`;
  return h('div', { class: 'bar-line' }, h('span', {}, label), bar, h('span', { class: 'muted' }, `${solved}/${total}`));
}

function labCard(lab, env) {
  const active = env.app?.activeLab === lab.id;
  return h('a', { class: 'card lab-card', href: `/labs/${lab.id}`, 'data-lab': lab.id },
    h('div', { class: 'row between' }, h('span', { class: 'lab-num' }, `LAB ${String(lab.order).padStart(2, '0')}`),
      h('span', { class: 'meta' }, active ? badge('b-active', 'Running') : null, badge(`b-${lab.status}`, STATUS[lab.status]))),
    h('h3', {}, lab.title),
    h('p', {}, lab.summary),
    h('div', { class: 'meta' }, ...categoryBadges(lab), badge(`b-${lab.difficulty}`, DIFF[lab.difficulty]), badge('b-cwe', lab.cwe[0])));
}

/** The category badge, then for API labs the technique (an XSS category) as a second category badge. */
function categoryBadges(lab) {
  const out = [badge('b-cat', lab.categoryName)];
  if (lab.technique) out.push(h('span', { class: 'badge b-cat b-technique', title: 'Technique' }, lab.techniqueName));
  return out;
}

async function renderCatalog() {
  const data = await api('/api/overview');
  renderEnv(data.environment, data.appOrigin, data.labs);
  const list = h('div', { class: 'grid labs', id: 'lab-grid' });
  const draw = () => {
    const q = filters.q.toLowerCase();
    const labs = data.labs.filter((l) => (filters.category === 'all' || l.category === filters.category) &&
      (filters.difficulty === 'all' || l.difficulty === filters.difficulty) && (filters.status === 'all' || l.status === filters.status) &&
      (!q || `${l.title} ${l.summary} ${l.route} ${l.cwe.join(' ')} ${l.categoryName} ${l.techniqueName || ''} ${l.apiName || ''}`.toLowerCase().includes(q)));
    list.replaceChildren(...(labs.length ? labs.map((l) => labCard(l, data.environment)) : [h('p', { class: 'muted' }, 'No labs match these filters.')]));
  };
  const chips = h('div', { class: 'filters' },
    ...[{ id: 'all', name: 'All categories' }, ...data.categories].map((c) => h('button', { class: `chip ${filters.category === c.id ? 'on' : ''}`, type: 'button', onclick: (e) => {
      filters.category = c.id;
      chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === e.currentTarget));
      draw();
    } }, c.id === 'all' ? c.name : `${c.name} (${c.total})`)));
  const difficulty = h('select', { class: 'input', 'aria-label': 'Difficulty', onchange: (e) => { filters.difficulty = e.target.value; draw(); } },
    h('option', { value: 'all' }, 'All difficulties'), ...Object.entries(DIFF).map(([v, n]) => h('option', { value: v, selected: filters.difficulty === v }, n)));
  const status = h('select', { class: 'input', 'aria-label': 'Status', onchange: (e) => { filters.status = e.target.value; draw(); } },
    h('option', { value: 'all' }, 'Any status'), ...Object.entries(STATUS).map(([v, n]) => h('option', { value: v, selected: filters.status === v }, n)));
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search labs, routes, CWE…', value: filters.q, oninput: (e) => { filters.q = e.target.value; draw(); } });

  view.replaceChildren(
    h('section', { class: 'hero' },
      h('div', { class: 'card card-pad' },
        h('h1', {}, 'Cross-site scripting labs'),
        h('p', { class: 'muted' }, `Find, exploit, understand and fix XSS inside NexaConnect, a realistic collaboration platform: ${data.totals.total} labs on five levels, from Beginner to Insane, ${data.labs.filter((l) => l.api).length} of them through its REST, SOAP and GraphQL APIs. Each lab enables exactly one weakness; everything else runs its secure implementation. Completion is verified by watching a simulated colleague’s real Chromium session.`),
        h('div', { class: 'bars' }, ...data.categories.map((c) => barLine(c.name, c.solved, c.total)))),
      h('div', { class: 'card card-pad' },
        h('div', { class: 'stat-row' }, progressRing(data.totals.solved, data.totals.total),
          h('div', {}, h('strong', {}, `${data.totals.solved} / ${data.totals.total}`), h('span', { class: 'muted small' }, 'labs solved'), h('div', { class: 'small muted' }, `${data.totals.inProgress} in progress`))),
        h('div', { class: 'bars', style: 'margin-top:14px' }, ...data.difficulties.map((d) => barLine(DIFF[d.id], d.solved, d.total))))),
    h('div', { class: 'row between' }, chips, h('div', { class: 'row' }, difficulty, status, search)),
    list);
  draw();
}

// ---------- Lab page ----------

function resultPanel(payload) {
  const { result, profile, solvedNow } = payload;
  const parts = [];
  const hit = result.executions.find((e) => e.originMatches && e.routeMatches);
  if (result.error && !result.executions.length) parts.push(h('div', { class: 'result err' }, h('strong', {}, 'Could not run the simulation. '), result.error));
  else if (solvedNow) parts.push(h('div', { class: 'result ok' }, h('strong', {}, 'Solved! '), `Script executed in the victim's browser on ${hit.url}: ${hit.type}(${JSON.stringify(hit.message)}).`));
  else if (result.solved) parts.push(h('div', { class: 'result info' }, h('strong', {}, 'Execution observed '), `on ${hit.url}, but the ${profile} build is running so progress was not changed.`));
  else if (profile === 'secure') parts.push(h('div', { class: 'result info' }, h('strong', {}, 'Patched build: '), 'no script execution was observed. The secure implementation neutralised the input.'));
  else if (result.executions.length) parts.push(h('div', { class: 'result fail' }, h('strong', {}, 'Script ran, but not where the lab expects. '), `Dialogs: ${result.executions.map((e) => e.url).join(', ')}`));
  else parts.push(h('div', { class: 'result fail' }, h('strong', {}, 'No script execution observed. '), 'The victim completed the visit without any alert(), confirm() or prompt() dialog on the NexaConnect origin.'));

  const section = (title, lines) => lines.length ? h('div', { style: 'margin-top:10px' }, h('div', { class: 'small muted' }, title), h('div', { class: 'log' }, lines.join('\n'))) : null;
  parts.push(
    section('Victim session', result.steps.map((s) => `${s.ok ? '✓' : '✗'} ${s.detail}${s.error ? ` — ${s.error}` : ''} (${s.ms} ms)`)),
    section('Dialogs (execution marker)', result.executions.map((e) => `${e.at}  ${e.type}(${JSON.stringify(e.message)}) on ${e.url}`)),
    section('Console', result.console.map((c) => `[${c.type}] ${c.text}`)),
    section('Page errors', result.pageErrors),
    section('Blocked requests (outside the lab origin)', result.blockedRequests),
    result.steps.length ? h('p', { class: 'small muted', style: 'margin-top:8px' }, `Run took ${result.durationMs} ms in a fresh, isolated Chromium context.`) : null);
  return h('div', {}, ...parts);
}

function codeSection(lab) {
  if (!lab.code.length) return h('p', { class: 'muted' }, 'Source excerpts are unavailable.');
  return h('div', {}, ...lab.code.map((c) => h('div', { class: 'code-block' }, h('div', { class: 'file' }, `${c.file}:${c.startLine}-${c.endLine}`), h('pre', {}, h('code', {}, c.code)))));
}

async function renderLab(id) {
  const data = await api(`/api/labs/${encodeURIComponent(id)}`);
  const { lab, progress, environment: env, appOrigin } = data;
  renderEnv(env, appOrigin, null);
  const running = env.app?.activeLab === lab.id;
  const profile = running ? env.app.profile : null;
  const resultBox = h('div', { id: 'verify-result', style: 'margin-top:12px' });
  const statusBadge = badge(`b-${progress.status}`, STATUS[progress.status]);
  statusBadge.id = 'lab-status';

  async function act(button, fn) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Working…';
    try { await fn(); } catch (err) { toast(err.message); } finally { button.disabled = false; button.textContent = label; }
  }

  const launchBtn = h('button', { class: 'btn btn-primary btn-block', type: 'button', id: 'launch-lab', onclick: (e) => act(e.currentTarget, async () => { await api(`/api/labs/${lab.id}/launch`, { profile: 'vulnerable' }); toast('Lab launched — the application was reset.'); route(); }) }, running && profile === 'vulnerable' ? 'Relaunch lab (vulnerable build)' : 'Launch lab');
  const secureBtn = h('button', { class: 'btn btn-secondary btn-block', type: 'button', id: 'launch-secure', onclick: (e) => act(e.currentTarget, async () => { await api(`/api/labs/${lab.id}/launch`, { profile: 'secure' }); toast('Patched build running for this lab.'); route(); }) }, 'Run against the patched build');
  const resetBtn = h('button', { class: 'btn btn-danger btn-block', type: 'button', id: 'reset-lab', disabled: !running, onclick: (e) => act(e.currentTarget, async () => { await api(`/api/labs/${lab.id}/reset`, {}); toast('Lab reset: database restored and sessions revoked.'); route(); }) }, 'Reset lab');

  const urlInput = h('input', { class: 'input', id: 'deliver-url', type: 'url', style: 'width:100%', placeholder: `${appOrigin}${(lab.application.route || '/').replace(/\[[^\]]+\]/g, '…')}?…` });
  const verifyBtn = h('button', { class: 'btn btn-primary btn-block', type: 'button', id: 'verify-lab', disabled: !running, onclick: (e) => act(e.currentTarget, async () => {
    resultBox.replaceChildren(h('div', { class: 'result info' }, 'The victim is signing in and browsing in a fresh Chromium session…'));
    try {
      const payload = await api(`/api/labs/${lab.id}/verify`, { deliveredUrl: urlInput.value });
      resultBox.replaceChildren(resultPanel(payload));
      // The solve itself is announced by the shared solve notification; the badge updates in place.
      if (payload.solvedNow) { statusBadge.className = 'badge b-solved'; statusBadge.textContent = STATUS.solved; }
    } catch (err) {
      resultBox.replaceChildren(h('div', { class: 'result err' }, err.message));
    }
  }) }, lab.delivery === 'url' ? 'Deliver link to victim' : 'Run victim simulation');

  const victim = data.accounts.find((a) => a.username === lab.completion.victim);
  const controlCard = h('div', { class: 'card card-pad stack sticky' },
    h('div', {}, h('h2', {}, 'Lab environment'),
      h('p', { class: 'small muted' }, running ? (profile === 'vulnerable' ? 'Running: vulnerable build.' : 'Running: patched (secure) build on a fresh database. Repeat your exploit in NexaConnect, then run the check to confirm the fix holds.') : 'Not running. Launching resets NexaConnect to a fresh database and signs everyone out.')),
    launchBtn, secureBtn, resetBtn,
    h('a', { class: 'btn btn-secondary btn-block', href: `${appOrigin}/login`, target: '_blank', rel: 'noopener noreferrer' }, 'Open NexaConnect ↗'),
    ...solveNodes,
    h('hr', { class: 'rule' }),
    h('div', {}, h('h2', {}, lab.delivery === 'url' ? 'Deliver an exploit link' : 'Check your solution'),
      h('p', { class: 'small muted' }, lab.delivery === 'url'
        ? `${victim?.name || lab.completion.victim} will sign in and open the NexaConnect link you paste here. Only links to ${appOrigin} are followed.`
        : `${victim?.name || lab.completion.victim} will sign in and use the affected feature normally.`)),
    lab.delivery === 'url' ? urlInput : null,
    verifyBtn,
    running ? null : h('p', { class: 'small muted' }, 'Launch the lab to enable verification.'),
    resultBox);

  const hintsBox = h('div', {});
  const drawHints = (hints, count) => {
    hintsBox.replaceChildren(...hints.map((t, i) => h('div', { class: 'hint' }, h('strong', {}, `Hint ${i + 1}. `), t)),
      hints.length < count ? h('button', { class: 'btn btn-secondary', type: 'button', id: 'reveal-hint', onclick: async () => { const r = await api(`/api/labs/${lab.id}/hint`, {}); drawHints(r.hints, r.hintCount); } }, hints.length ? 'Show next hint' : 'Show first hint') : h('p', { class: 'small muted' }, 'All hints revealed.'));
  };
  drawHints(lab.hints, lab.hintCount);

  const solutionBox = h('div', {});
  const drawSolution = (sol) => {
    solutionBox.replaceChildren(sol
      ? h('div', {}, h('div', { class: 'small muted' }, 'Reference payload'), h('pre', {}, h('code', {}, sol.payload)), h('div', { class: 'prose', html: sol.walkthroughHtml }))
      : h('div', {}, h('p', { class: 'muted' }, 'Try the hints first. The walkthrough explains every step and why it works.'),
        h('button', { class: 'btn btn-secondary', type: 'button', id: 'reveal-solution', onclick: async () => {
          const sol = await api(`/api/labs/${lab.id}/solution`, {});
          // A hard-level lab shows its details once the walkthrough is open: draw the page again with them.
          if (lab.detailsHidden) { await renderLab(lab.id); document.querySelector('#reveal-solution')?.remove(); return; }
          drawSolution(sol);
        } }, 'Show solution walkthrough')));
  };
  drawSolution(lab.solution);

  const impl = lab.implementation || {};
  const hidden = () => h('p', { class: 'muted' }, HIDDEN_DETAIL);
  const details = h('div', { class: 'card' },
    h('details', { class: 'section', open: true }, h('summary', {}, `Hints (${lab.hintCount})`), h('div', {}, hintsBox)),
    h('details', { class: 'section' }, h('summary', {}, 'Solution walkthrough'), h('div', {}, solutionBox)),
    h('details', { class: 'section' }, h('summary', {}, 'Source-to-sink data flow'), lab.detailsHidden ? h('div', {}, hidden()) : h('div', {},
      h('ol', { class: 'clean' }, ...(impl.data_flow || []).map((s) => h('li', {}, s))),
      h('dl', { class: 'facts', style: 'margin-top:12px' }, h('dt', {}, 'Output context'), h('dd', {}, lab.outputContext), h('dt', {}, 'Sink'), h('dd', {}, h('code', {}, lab.sink))))),
    h('details', { class: 'section' }, h('summary', {}, 'Root cause and remediation'), lab.detailsHidden ? h('div', {}, hidden()) : h('div', {},
      h('h3', {}, 'Root cause'), h('p', {}, impl.root_cause), h('h3', {}, 'Remediation'), h('p', {}, impl.remediation),
      h('dl', { class: 'facts' }, h('dt', {}, 'Vulnerable'), h('dd', {}, impl.vulnerable), h('dt', {}, 'Secure'), h('dd', {}, impl.secure), h('dt', {}, 'Secure reference'), h('dd', {}, h('code', {}, impl.secure_reference))))),
    h('details', { class: 'section' }, h('summary', {}, 'Vulnerable and secure implementation (source)'), lab.detailsHidden ? h('div', {}, hidden()) : h('div', {},
      h('p', { class: 'small muted' }, 'Both code paths ship in NexaConnect. Only this lab’s vulnerable branch is enabled while it runs; the browser bundle is rebuilt per lab so unused branches never reach the browser.'),
      codeSection(lab))),
    h('details', { class: 'section' }, h('summary', {}, 'Reset procedure and manifest'), h('div', {},
      h('p', {}, lab.reset?.procedure), h('p', { class: 'small' }, h('code', {}, lab.reset?.control_api || '')),
      lab.detailsHidden ? h('p', { class: 'small muted' }, 'The manifest can be downloaded once the lab is solved or its walkthrough is opened.')
        : h('a', { class: 'btn btn-secondary', href: `/api/labs/${lab.id}/manifest.yaml` }, 'Download lab-manifest.yaml'))));

  view.replaceChildren(
    h('div', { class: 'lab-head' },
      h('div', { class: 'crumbs' }, h('a', { href: '/#/' }, 'Labs'), ` / ${lab.categoryName} / LAB ${String(lab.order).padStart(2, '0')}`),
      h('h1', {}, lab.title),
      h('div', { class: 'row' }, statusBadge, ...categoryBadges(lab), badge(`b-${lab.difficulty}`, DIFF[lab.difficulty]),
        badge('b-cwe', lab.cwe.primary), ...(lab.cwe.related || []).map((r) => h('span', { class: 'badge b-cwe', title: r.name }, r.id)),
        progress.solvedAt ? h('span', { class: 'small muted' }, `Solved ${new Date(progress.solvedAt).toLocaleString()}`) : null)),
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'stack' },
        h('section', { class: 'card card-pad' }, h('h2', {}, 'Scenario'), h('div', { class: 'prose', html: lab.descriptionHtml })),
        h('section', { class: 'card card-pad' }, h('h2', {}, 'Lab details'), h('dl', { class: 'facts' },
          ...(lab.api ? [
            h('dt', {}, 'API'), h('dd', { id: 'lab-api-type' }, lab.apiName),
            h('dt', {}, 'Entry point'), h('dd', {}, h('code', { id: 'lab-api-entry' }, lab.apiEntry?.endpoint || '')),
            ...(lab.apiEntry?.docs ? [h('dt', {}, 'API documentation'), h('dd', {}, h('code', {}, lab.apiEntry.docs))] : [])
          ] : []),
          h('dt', {}, 'Application route'), h('dd', {}, h('code', {}, lab.route)),
          h('dt', {}, 'Feature'), h('dd', {}, lab.application.feature),
          h('dt', {}, 'Vulnerable input'), lab.detailsHidden ? h('dd', { id: 'lab-input-hidden', class: 'muted' }, HIDDEN_DETAIL) : h('dd', {}, `${lab.vulnerableInput.source} — `, h('code', {}, lab.vulnerableInput.name)),
          h('dt', {}, 'Completion condition'), h('dd', {}, lab.completion.condition),
          h('dt', {}, 'Execution marker'), h('dd', {}, 'Any alert(), confirm() or prompt() dialog observed by Chromium on the NexaConnect origin, on the lab route.'))),
        h('section', { class: 'card card-pad grid', style: 'grid-template-columns:1fr 1fr' },
          h('div', {}, h('h2', {}, 'Learning objectives'), h('ul', { class: 'clean' }, ...lab.learningObjectives.map((o) => h('li', {}, o)))),
          h('div', {}, h('h2', {}, 'Prerequisites'), h('ul', { class: 'clean' }, ...lab.prerequisites.map((o) => h('li', {}, o))))),
        h('section', { class: 'card card-pad' }, h('h2', {}, 'Accounts'),
          h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Username'), h('th', {}, 'Password'), h('th', {}, 'Role in this lab'))),
            h('tbody', {}, ...data.accounts.filter((a) => a.involved).map((a) => h('tr', {}, h('td', {}, h('code', {}, a.username)), h('td', {}, h('code', {}, a.password)), h('td', {}, a.username === lab.completion.victim && a.username !== 'alex.rivera' ? `${a.name} — victim` : a.username === lab.completion.victim ? 'You (attacker and viewer)' : 'You (attacker)')))))),
        details,
        h('div', { class: 'row between' },
          lab.previous ? h('a', { class: 'btn btn-secondary', href: `/labs/${lab.previous}` }, '← Previous lab') : h('span'),
          lab.next ? h('a', { class: 'btn btn-secondary', href: `/labs/${lab.next}` }, 'Next lab →') : h('span'))),
      controlCard));
  window.scrollTo(0, 0);
}

// ---------- Progress & accounts ----------

async function renderProgress() {
  const data = await api('/api/overview');
  renderEnv(data.environment, data.appOrigin, data.labs);
  view.replaceChildren(
    h('div', { class: 'row between', style: 'margin-bottom:14px' }, h('h1', {}, 'Progress'),
      h('button', { class: 'btn btn-danger', type: 'button', id: 'reset-progress', onclick: async () => {
        if (!document.getElementById('confirm-reset')) {
          view.prepend(h('div', { class: 'result fail', id: 'confirm-reset', style: 'margin-bottom:12px' }, 'Click "Reset all progress" again to confirm. Solved labs, hints and attempts will be cleared.'));
          return;
        }
        await api('/api/progress/reset', {});
        toast('Progress cleared.');
        renderProgress();
      } }, 'Reset all progress')),
    h('div', { class: 'card card-pad table-scroll' },
      h('table', { class: 'tbl progress-tbl' }, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Lab'), h('th', { class: 'col-category' }, 'Category'), h('th', {}, 'Difficulty'), h('th', {}, 'Status'))),
        h('tbody', {}, ...data.labs.map((l) => h('tr', {}, h('td', { class: 'lab-num' }, String(l.order).padStart(2, '0')), h('td', {}, h('a', { href: `/labs/${l.id}` }, l.title)),
          h('td', { class: 'col-category' }, l.techniqueName ? `${l.categoryName} · ${l.techniqueName}` : l.categoryName), h('td', {}, badge(`b-${l.difficulty}`, DIFF[l.difficulty])), h('td', {}, badge(`b-${l.status}`, STATUS[l.status]))))))),
    h('div', { class: 'row', style: 'margin-top:14px' },
      h('button', { class: 'btn btn-secondary', type: 'button', onclick: async () => { await api('/api/environment/stop', {}); toast('All labs stopped: NexaConnect now runs every secure implementation.'); renderProgress(); } }, 'Stop running lab (secure mode)'),
      ...solveNodes));
}

async function renderAccounts() {
  const data = await api('/api/labs/reflected-search');
  renderEnv(data.environment, data.appOrigin, null);
  view.replaceChildren(h('h1', {}, 'Synthetic accounts'),
    h('p', { class: 'muted' }, 'All accounts are fictional and share one lab password. Simulated users are driven by the validator in their own isolated browser sessions.'),
    h('div', { class: 'card card-pad table-scroll' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Username'), h('th', {}, 'Name'), h('th', {}, 'Role'), h('th', {}, 'Used as'), h('th', {}, 'Password'))),
      h('tbody', {}, ...data.accounts.map((a) => h('tr', {}, h('td', {}, h('code', {}, a.username)), h('td', {}, a.name), h('td', {}, a.role), h('td', {}, a.use), h('td', {}, h('code', {}, a.password))))))),
    h('p', { class: 'small muted', style: 'margin-top:12px' }, `Ten more synthetic colleagues exist in the workspace for realism. Sign in at ${data.appOrigin}/login with a username or e-mail address.`));
}

// ---------- Router ----------

async function route() {
  parkSolveControls();
  setActiveNav();
  const hash = location.hash || '#/';
  const labPath = location.pathname.match(/^\/labs\/([a-z0-9-]+)\/?$/);
  const labHash = hash.match(/^#\/labs\/([a-z0-9-]+)$/);
  try {
    // A lab's page is its own document (/labs/<id>), so its solve notification knows the lab. Older
    // #/labs/<id> links go there; on a lab page, the other hash routes render in place.
    if (labHash && labHash[1] !== labPath?.[1]) { location.replace(`/labs/${labHash[1]}`); return; }
    if (labPath && (!location.hash || labHash)) await renderLab(labPath[1]);
    else if (hash === '#/progress') await renderProgress();
    else if (hash === '#/accounts') await renderAccounts();
    else await renderCatalog();
  } catch (err) {
    view.replaceChildren(h('div', { class: 'result err' }, `Could not load this page: ${err.message}`));
  }
}

window.addEventListener('hashchange', route);
route();
