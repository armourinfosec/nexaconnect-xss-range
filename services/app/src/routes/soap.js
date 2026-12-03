// The legacy sync services: SOAP endpoints (POST), their WSDL (?wsdl) and the service and operation pages that
// the old .NET services offered (GET, ?op=<Operation>).
import express, { Router } from 'express';
import { escapeHtml, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { handleSoap } from '../soap/envelope.js';
import { sampleRequests, wsdlFor } from '../soap/wsdl.js';
import { directoryService } from '../soap/directory.js';
import { calendarService } from '../soap/calendar.js';
import { helpdeskService } from '../soap/helpdesk.js';
import { reportingService } from '../soap/reporting.js';
import { documentService } from '../soap/documents.js';
import { statusSyncService } from '../soap/status-sync.js';
import { contactService } from '../soap/contacts.js';
import { expenseService } from '../soap/expenses.js';

// The legacy directory and calendar sync services (their sign-in problems are summarised on the Sync log).
export const SOAP_SERVICES = [directoryService, calendarService];
// The newer workspace services: partner helpdesk, reporting, meeting documents, status, contacts and expenses.
export const WORKSPACE_SOAP_SERVICES = [helpdeskService, reportingService, documentService, statusSyncService, contactService, expenseService];

const router = Router();
const xmlBody = express.text({ type: ['text/xml', 'application/soap+xml', 'application/xml'], limit: '200kb' });

// #region lab:soap-operation-help
// A service page asked for an operation the service does not have.
function unknownOperationHtml(service, name) {
  if (isVulnerable('soap-operation-help')) {
    // VULNERABLE: the operation name from the query string is written into the page as it came.
    return `${service.name} has no operation named <b>${name}</b>.`;
  }
  // SECURE: the name is HTML-encoded like every other value on the page.
  return `${service.name} has no operation named <b>${escapeHtml(name)}</b>.`;
}
// #endregion lab:soap-operation-help

for (const service of [...SOAP_SERVICES, ...WORKSPACE_SOAP_SERVICES]) {
  router.get(service.path, (req, res) => {
    const origin = `${req.protocol}://${req.get('host')}`;
    if (Object.hasOwn(req.query, 'wsdl') || Object.hasOwn(req.query, 'WSDL')) {
      return res.type('text/xml; charset=utf-8').send(service.wsdl?.(origin, req.query) ?? wsdlFor(service, origin));
    }
    // Operations marked hidden are described in the WSDL only, not on the service pages.
    const shown = { ...service, operations: service.operations.filter((o) => !o.hidden) };
    const view = { service: shown, op: null, samples: null, missingHtml: null, origin };
    if (req.query.op === undefined) return res.render('soap/service', view);
    const name = str(req.query.op);
    const op = shown.operations.find((o) => o.name === name);
    if (!op) return res.status(404).render('soap/service', { ...view, missingHtml: unknownOperationHtml(service, name) });
    return res.render('soap/service', { ...view, op, samples: sampleRequests(service, op, req.get('host')) });
  });
  // HTTP GET binding of the old ASMX services (StatusSync): /soap/<Service>/<Operation>?<Parameter>=…
  if (service.httpGet) router.get(`${service.path}/:operation`, (req, res, next) => service.httpGet(req, res, next));
  router.post(service.path, service.bodyReader || xmlBody, (req, res) => handleSoap(service, req, res));
}

export default router;
