// ReportingService: scheduled e-mail reports for the BI exports. A legacy SOAP 1.1 service with the rpc/encoded
// binding (SOAP section 5 encoding): parameters may be sent by reference, <name href="#id1"/>, with the value in a
// multiRef element elsewhere in the Body. Schedules are listed under Administration › Report schedules.
import { q } from '../db/index.js';
import { isVulnerable } from '../lib/labs.js';
import { SoapFault, actionOf, expectOnly } from './envelope.js';
import { attr, child, elements, textOf, xmlEscape } from './xml.js';

const ENC = 'http://schemas.xmlsoap.org/soap/encoding/';
const NAMESPACE = 'urn:halcyon-logistics:reporting:v1';
const EMAILS = /^[^\s@<>,]+@[^\s@<>,]+(?:\s*,\s*[^\s@<>,]+@[^\s@<>,]+){0,9}$/;
const CRON = /^(\S+\s+){4}\S+$/;

/** A parameter's value: its own text, or the text of the multiRef its href points to. */
function resolved(param, body) {
  const href = attr(param, 'href');
  if (!href) return textOf(param);
  if (!href.startsWith('#')) throw new SoapFault('Client', `Only local references are supported (href="#id"), not '${href}'.`);
  const target = elements(body).find((n) => attr(n, 'id') === href.slice(1));
  if (!target) throw new SoapFault('Client', `No element with id '${href.slice(1)}' for the reference in ${param.local}.`);
  if (elements(target).length) throw new SoapFault('Client', `The value referenced by ${param.local} must be text.`);
  return textOf(target);
}

/** The parameter checks; `skip(name)` leaves a parameter out. */
function checkValues(values, skip = () => false) {
  if (!skip('name') && (!values.name.trim() || values.name.length > 80 || /[<>]/.test(values.name))) throw new SoapFault('Client', 'name must be plain text of 1 to 80 characters.');
  if (!skip('recipients') && !EMAILS.test(values.recipients.trim())) throw new SoapFault('Client', 'recipients must be 1 to 10 e-mail addresses, separated by commas.');
  if (!skip('cron') && !CRON.test(values.cron.trim())) throw new SoapFault('Client', 'cron must have five fields, for example 0 7 * * 1.');
}

function rpcEncodedWsdl(service, origin) {
  const ns = service.namespace;
  const parts = (list) => list.map(([n, t]) => `<wsdl:part name="${n}" type="${t}"/>`).join('');
  const ops = service.operations;
  return `<?xml version="1.0" encoding="utf-8"?>
<wsdl:definitions xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/" xmlns:soapenc="${ENC}" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:tns="${ns}" targetNamespace="${ns}" name="${service.name}">
  <wsdl:documentation>${xmlEscape(service.description)} Authentication: a WS-Security UsernameToken with your NexaConnect account name and password.</wsdl:documentation>
  ${ops.map((op) => `<wsdl:message name="${op.name}Request">${parts(op.rpcIn)}</wsdl:message>
  <wsdl:message name="${op.name}Response">${parts(op.rpcOut)}</wsdl:message>`).join('\n  ')}
  <wsdl:portType name="${service.name}Port">
    ${ops.map((op) => `<wsdl:operation name="${op.name}"><wsdl:documentation>${xmlEscape(op.doc)}</wsdl:documentation><wsdl:input message="tns:${op.name}Request"/><wsdl:output message="tns:${op.name}Response"/></wsdl:operation>`).join('\n    ')}
  </wsdl:portType>
  <wsdl:binding name="${service.name}Binding" type="tns:${service.name}Port">
    <soap:binding style="rpc" transport="http://schemas.xmlsoap.org/soap/http"/>
    ${ops.map((op) => `<wsdl:operation name="${op.name}"><soap:operation soapAction="${actionOf(service, op.name)}"/><wsdl:input><soap:body use="encoded" namespace="${ns}" encodingStyle="${ENC}"/></wsdl:input><wsdl:output><soap:body use="encoded" namespace="${ns}" encodingStyle="${ENC}"/></wsdl:output></wsdl:operation>`).join('\n    ')}
  </wsdl:binding>
  <wsdl:service name="${service.name}">
    <wsdl:port name="${service.name}Port" binding="tns:${service.name}Binding"><soap:address location="${xmlEscape(origin + service.path)}"/></wsdl:port>
  </wsdl:service>
</wsdl:definitions>
`;
}

export const reportingService = {
  name: 'ReportingService',
  path: '/soap/ReportingService',
  namespace: NAMESPACE,
  description: 'Scheduled e-mail reports for the Halcyon Logistics BI exports (legacy, SOAP 1.1, rpc/encoded).',
  wsdl: (origin) => rpcEncodedWsdl(reportingService, origin),
  types: {},
  operations: [
    {
      name: 'ScheduleReport',
      bindings: ['1.1'],
      doc: 'Schedules a report e-mail. name: up to 80 characters of plain text; recipients: up to 10 addresses; cron: five fields.',
      input: [{ name: 'name', type: 'xs:string' }, { name: 'recipients', type: 'xs:string' }, { name: 'cron', type: 'xs:string' }],
      output: [{ name: 'scheduleId', type: 'xs:int' }],
      rpcIn: [['name', 'xsd:string'], ['recipients', 'xsd:string'], ['cron', 'xsd:string']],
      rpcOut: [['scheduleId', 'xsd:int']],
      sample: `<name xsi:type="xsd:string" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">Weekly carrier SLA</name>
<recipients>ops@halcyon-logistics.test</recipients>
<cron>0 7 * * 1</cron>`,
      handler({ node, body, user }) {
        expectOnly(node, ['name', 'recipients', 'cron']);
        const params = Object.fromEntries(['name', 'recipients', 'cron'].map((n) => [n, child(node, n)]));
        for (const [n, p] of Object.entries(params)) if (!p) throw new SoapFault('Client', `ScheduleReport needs a ${n} parameter.`);
        let values;
        // #region lab:soap-reporting-multiref
        if (isVulnerable('soap-reporting-multiref')) {
          // VULNERABLE: the parameters are validated as they appear in the operation element (the literal check
          // written for the document/literal services). A parameter sent by reference, <name href="#id1"/>, has no
          // text of its own and is left to the SOAP-encoding decoder, which resolves the multiRef without a check.
          const literal = Object.fromEntries(Object.entries(params).map(([n, p]) => [n, textOf(p)]));
          checkValues(literal, (n) => attr(params[n], 'href') !== undefined);
          values = Object.fromEntries(Object.entries(params).map(([n, p]) => [n, resolved(p, body)]));
        } else {
          // SECURE: references are resolved first, and the values that will be stored are the values validated.
          values = Object.fromEntries(Object.entries(params).map(([n, p]) => [n, resolved(p, body)]));
          checkValues(values);
        }
        // #endregion lab:soap-reporting-multiref
        const id = Number(q.run('INSERT INTO report_schedules (owner_id, name, recipients, cron) VALUES (?, ?, ?, ?)',
          user.id, values.name.trim().slice(0, 500), values.recipients.trim().slice(0, 500), values.cron.trim().slice(0, 100)).lastInsertRowid);
        return `<scheduleId xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xsi:type="xsd:int">${id}</scheduleId>`;
      }
    },
    {
      name: 'ListSchedules',
      bindings: ['1.1'],
      doc: 'Lists your report schedules.',
      input: [],
      output: [{ name: 'schedules', type: 'xs:string' }],
      rpcIn: [],
      rpcOut: [['schedules', 'soapenc:Array']],
      sample: '',
      handler({ node, user }) {
        expectOnly(node, []);
        const rows = q.all('SELECT * FROM report_schedules WHERE owner_id = ? ORDER BY id', user.id);
        return `<schedules>${rows.map((r) => `<item><id>${r.id}</id><name>${xmlEscape(r.name)}</name><cron>${xmlEscape(r.cron)}</cron></item>`).join('')}</schedules>`;
      }
    }
  ]
};
