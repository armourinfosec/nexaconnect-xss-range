// Incident page: the commander writes the postmortem in the editor; it is saved through the web client's API.
import { api } from '../lib/dom.js';

export function initIncident() {
  const form = document.getElementById('postmortem-form');
  if (!form) return;
  const status = document.getElementById('postmortem-status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const html = form.querySelector('input[name="postmortem_html"]').value;
    status.textContent = 'Saving…';
    try {
      await api(`/api/v2/internal/incidents/${encodeURIComponent(form.dataset.incident)}/postmortem`, { method: 'PUT', body: { html } });
      location.reload();
    } catch {
      status.textContent = 'Not saved.';
    }
  });
}
