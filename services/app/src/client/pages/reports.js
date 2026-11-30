// Report builder chart and the custom metric calculator.
import { api, h } from '../lib/dom.js';

function drawBars(chart, labels, rows) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.opened, r.closed)));
  chart.replaceChildren(...rows.flatMap((r) => {
    const a = h('div', { class: 'bar', title: `${r.label}: ${r.opened} opened` });
    a.style.height = `${Math.round((r.opened / max) * 100)}%`;
    const b = h('div', { class: 'bar alt', title: `${r.label}: ${r.closed} closed` });
    b.style.height = `${Math.round((r.closed / max) * 100)}%`;
    return [a, b];
  }));
  labels.replaceChildren(...rows.map((r) => h('span', {}, r.label)));
}

export async function initReportBuilder() {
  const config = window.reportRequest;
  if (!config) return;
  document.getElementById('report-title').textContent = config.title;
  document.title = `${config.title} · NexaConnect`;
  try {
    const data = await api(`/api/reports/${encodeURIComponent(config.report)}/data?range=${encodeURIComponent(config.range)}`);
    drawBars(document.getElementById('report-chart'), document.getElementById('report-labels'), data.rows);
    document.getElementById('report-rows').replaceChildren(...data.rows.map((r) => h('tr', {}, h('td', {}, r.label), h('td', {}, String(r.opened)), h('td', {}, String(r.closed)), h('td', {}, String(r.cycle_time_hours)), h('td', {}, String(r.csat)))));
  } catch {
    document.getElementById('report-chart').textContent = 'Report data is unavailable.';
  }
}

// ---------- Custom metric ----------

const FIELDS = ['opened', 'closed', 'cycle_time_hours', 'csat'];

// Arithmetic over the known fields only: numbers, field names, + - * / ( ).
function safeArithmetic(expression) {
  const tokens = expression.match(/\s*(\d+(?:\.\d+)?|[A-Za-z_]+|[-+*/()])\s*/g);
  if (!tokens || tokens.join('').replace(/\s+/g, '') !== expression.replace(/\s+/g, '')) throw new Error('Unsupported formula');
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const output = [];
  const ops = [];
  for (const raw of tokens.map((t) => t.trim())) {
    if (/^\d/.test(raw)) output.push({ num: Number(raw) });
    else if (/^[A-Za-z_]+$/.test(raw)) {
      if (!FIELDS.includes(raw)) throw new Error(`Unknown field: ${raw}`);
      output.push({ field: raw });
    } else if (raw === '(') ops.push(raw);
    else if (raw === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') output.push({ op: ops.pop() });
      if (ops.pop() !== '(') throw new Error('Unbalanced parentheses');
    } else {
      while (ops.length && prec[ops[ops.length - 1]] >= prec[raw]) output.push({ op: ops.pop() });
      ops.push(raw);
    }
  }
  while (ops.length) {
    const op = ops.pop();
    if (op === '(') throw new Error('Unbalanced parentheses');
    output.push({ op });
  }
  return (row) => {
    const stack = [];
    for (const t of output) {
      if ('num' in t) stack.push(t.num);
      else if ('field' in t) stack.push(Number(row[t.field]));
      else {
        const b = stack.pop();
        const a = stack.pop();
        if (a === undefined || b === undefined) throw new Error('Incomplete formula');
        stack.push(t.op === '+' ? a + b : t.op === '-' ? a - b : t.op === '*' ? a * b : a / b);
      }
    }
    if (stack.length !== 1) throw new Error('Incomplete formula');
    return stack[0];
  };
}

// #region lab:dom-report-metric-eval
function compileMetric(expression) {
  if (LAB.domReportMetricEval) {
    // VULNERABLE: the formula from the shared link is compiled as JavaScript.
    // eslint-disable-next-line no-new-func
    return new Function('row', `with (row) { return (${expression}); }`);
  }
  // SECURE: parse the formula with a tiny arithmetic grammar; no evaluation
  // of code, and only whitelisted field names are accepted.
  return safeArithmetic(expression);
}
// #endregion lab:dom-report-metric-eval

export async function initCustomMetric() {
  const params = new URLSearchParams(location.search);
  const report = params.get('report') || 'delivery-throughput';
  const metric = params.get('metric') || 'closed / opened';
  const label = params.get('label') || 'Metric';
  document.getElementById('metric-report').value = report;
  document.getElementById('metric-expr').value = metric;
  document.getElementById('metric-label').value = label;
  document.getElementById('metric-heading').textContent = label;
  document.getElementById('metric-col').textContent = label;
  document.getElementById('copy-metric-link')?.addEventListener('click', async (event) => {
    try { await navigator.clipboard.writeText(location.href); event.currentTarget.textContent = 'Link copied'; } catch { /* ignore */ }
  });
  const tbody = document.getElementById('metric-rows');
  let data;
  try {
    data = await api(`/api/reports/${encodeURIComponent(report)}/data?range=12w`);
  } catch {
    tbody.replaceChildren(h('tr', {}, h('td', { colspan: '6', class: 'muted' }, 'Report data is unavailable.')));
    return;
  }
  let fn;
  try {
    fn = compileMetric(metric);
  } catch (err) {
    tbody.replaceChildren(h('tr', {}, h('td', { colspan: '6', class: 'muted' }, `Formula error: ${err.message}`)));
    return;
  }
  const values = [];
  tbody.replaceChildren(...data.rows.map((r) => {
    let value;
    try { value = Number(fn({ ...r })); } catch { value = NaN; }
    if (Number.isFinite(value)) values.push(value);
    return h('tr', {}, h('td', {}, r.label), h('td', {}, String(r.opened)), h('td', {}, String(r.closed)), h('td', {}, String(r.cycle_time_hours)), h('td', {}, String(r.csat)),
      h('td', {}, h('strong', {}, Number.isFinite(value) ? value.toFixed(2) : '—')));
  }));
  const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;
  document.getElementById('metric-summary').textContent = Number.isFinite(avg) ? `12-week average: ${avg.toFixed(2)}` : '';
}
