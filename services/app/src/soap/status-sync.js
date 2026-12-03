// StatusSync: component status for the carriers' monitoring tools. Besides SOAP 1.1 and 1.2 it keeps the old ASMX
// HTTP GET binding: GET /soap/StatusSync/GetComponentStatus?Component=<name> answers the result as text/xml.
import { q } from '../db/index.js';
import { isVulnerable } from '../lib/labs.js';
import { COMPONENTS } from '../api/rest-workspace.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { el, xmlEscape } from './xml.js';
import { wsdlFor } from './wsdl.js';

const NAMESPACE = 'urn:halcyon-logistics:status-sync:v1';
// Refused in Component (both builds): script elements, event handlers, script URLs.
const REFUSED = /<script|\bon[a-z]+\s*=|javascript\s*:/i;

function statusOf(name) {
  const component = COMPONENTS.find((c) => c.toLowerCase() === String(name).trim().toLowerCase());
  if (!component) return null;
  const open = q.one(`SELECT COUNT(*) AS n FROM incidents WHERE component = ? AND status <> 'resolved'`, component).n;
  return { component, status: open ? 'degraded' : 'operational', open };
}

// #region lab:soap-status-httpget-cdata
// The HTTP GET answer for a component name it does not know repeats the name.
function unknownComponentXml(name) {
  if (isVulnerable('soap-status-httpget-cdata')) {
    // VULNERABLE: the name is wrapped in a CDATA section so that "nothing in it is markup". A CDATA section ends at
    // the first ]]>, and the browser renders a text/xml answer as an XML document.
    return `<Component><![CDATA[${name}]]></Component>`;
  }
  // SECURE: the name is XML-escaped character data (no CDATA section to end).
  return `<Component>${xmlEscape(name)}</Component>`;
}
// #endregion lab:soap-status-httpget-cdata

function httpGetWsdl(origin) {
  const base = wsdlFor(statusSyncService, origin);
  const httpBinding = `<wsdl:binding name="StatusSyncHttpGet" type="tns:StatusSyncHttpGet">
    <http:binding verb="GET"/>
    <wsdl:operation name="GetComponentStatus"><http:operation location="/GetComponentStatus"/><wsdl:input><http:urlEncoded/></wsdl:input><wsdl:output><mime:mimeXml part="Body"/></wsdl:output></wsdl:operation>
  </wsdl:binding>
  <wsdl:portType name="StatusSyncHttpGet">
    <wsdl:operation name="GetComponentStatus"><wsdl:input message="tns:GetComponentStatusHttpGetIn"/><wsdl:output message="tns:GetComponentStatusHttpGetOut"/></wsdl:operation>
  </wsdl:portType>
  <wsdl:message name="GetComponentStatusHttpGetIn"><wsdl:part name="Component" type="s:string"/></wsdl:message>
  <wsdl:message name="GetComponentStatusHttpGetOut"><wsdl:part name="Body" element="tns:GetComponentStatusResult"/></wsdl:message>
  `;
  return base
    .replace('<wsdl:definitions ', '<wsdl:definitions xmlns:http="http://schemas.xmlsoap.org/wsdl/http/" xmlns:mime="http://schemas.xmlsoap.org/wsdl/mime/" xmlns:s="http://www.w3.org/2001/XMLSchema" ')
    .replace('<wsdl:service name="StatusSync">', `${httpBinding}<wsdl:service name="StatusSync">`)
    .replace('</wsdl:service>', `  <wsdl:port name="StatusSyncHttpGet" binding="tns:StatusSyncHttpGet"><http:address location="${xmlEscape(origin)}/soap/StatusSync"/></wsdl:port>\n  </wsdl:service>`);
}

export const statusSyncService = {
  name: 'StatusSync',
  path: '/soap/StatusSync',
  namespace: NAMESPACE,
  description: 'Component status for the carriers\' monitoring tools (SOAP 1.1, SOAP 1.2, and the HTTP GET binding of the old service).',
  wsdl: (origin) => httpGetWsdl(origin),
  types: {},
  operations: [
    {
      name: 'GetComponentStatus',
      doc: 'Status of one component (Carrier portal, Shipment events, Mobile app, Public API, Notifications). Monitoring tools without a SOAP stack use the HTTP GET binding: /soap/StatusSync/GetComponentStatus?Component=Carrier%20portal',
      input: [{ name: 'Component', type: 'xs:string' }],
      output: [{ name: 'Component', type: 'xs:string' }, { name: 'Status', type: 'xs:string' }, { name: 'OpenIncidents', type: 'xs:int' }],
      sample: '<Component>Carrier portal</Component>',
      handler({ node }) {
        expectOnly(node, ['Component']);
        const name = simpleValue(node, 'Component');
        const s = statusOf(name);
        if (!s) throw new SoapFault('Client', 'Unknown component. Components: ' + COMPONENTS.join(', ') + '.');
        return `${el('Component', s.component)}${el('Status', s.status)}${el('OpenIncidents', s.open)}`;
      }
    }
  ],
  httpGet(req, res, next) {
    if (req.params.operation !== 'GetComponentStatus') return next();
    const name = String(req.query.Component ?? req.query.component ?? '');
    const head = '<?xml version="1.0" encoding="utf-8"?>\n';
    res.type('text/xml; charset=utf-8').set('Cache-Control', 'no-store');
    if (!name) return res.status(400).send(`${head}<Error xmlns="${NAMESPACE}">Missing parameter: Component.</Error>\n`);
    if (REFUSED.test(name)) return res.status(400).send(`${head}<Error xmlns="${NAMESPACE}">Component contains characters that are not allowed.</Error>\n`);
    const s = statusOf(name);
    if (s) return res.send(`${head}<GetComponentStatusResult xmlns="${NAMESPACE}">${el('Component', s.component)}${el('Status', s.status)}${el('OpenIncidents', s.open)}</GetComponentStatusResult>\n`);
    return res.send(`${head}<GetComponentStatusResult xmlns="${NAMESPACE}">${unknownComponentXml(name.slice(0, 300))}<Status>unknown</Status><Message>No component with this name. Components: ${xmlEscape(COMPONENTS.join(', '))}.</Message></GetComponentStatusResult>\n`);
  }
};
