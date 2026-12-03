// Meetings: each meeting card shows a preview of its agenda (published by the room-booking tool through
// DocumentExchange).
import DOMPurify from 'dompurify';

// #region lab:soap-agenda-mtom
function showAgenda(target, html) {
  if (LAB.soapAgendaMtom) {
    // VULNERABLE: agendas are checked for scripts when DocumentExchange receives them, so the preview inserts the
    // stored agenda as it is.
    target.innerHTML = html;
  } else {
    // SECURE: the preview sanitises the agenda itself before inserting it (the service sanitises it too).
    target.replaceChildren(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true }));
  }
}
// #endregion lab:soap-agenda-mtom

export function initMeetings() {
  const agendas = JSON.parse(document.getElementById('meeting-agendas').textContent);
  for (const target of document.querySelectorAll('.agenda-preview[data-agenda]')) {
    const html = agendas[target.dataset.agenda] || '';
    if (html) showAgenda(target, html);
    else target.textContent = 'No agenda yet.';
  }
}
