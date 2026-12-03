// Client error page (Administration): shows the headline the page hands over (window.errorReport).
export function initClientError() {
  const report = window.errorReport;
  const target = document.getElementById('client-error-headline');
  if (report && target) target.textContent = String(report.headline ?? '');
}
