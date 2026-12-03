// SOAP 1.1 and 1.2 request handling shared by the sync services: binding detection, envelope checks, WS-Security
// UsernameToken sign-in, operation dispatch and faults in the format of the binding that was used.
import { q } from '../db/index.js';
import { verifyPassword } from '../lib/passwords.js';
import { NS, XmlError, attr, child, elements, parseXml, textOf, xmlEscape } from './xml.js';

export const PASSWORD_TEXT = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText';

export class SoapFault extends Error {
  /** code: Client | Server | VersionMismatch (SOAP 1.1 names; mapped to Sender/Receiver for SOAP 1.2). */
  constructor(code, message, detail = '') {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

/** Which binding the request uses, from its Content-Type (and SOAPAction for 1.1). */
export function bindingOf(req) {
  // An MTOM request (multipart/related) carries the SOAP content type in its start-info (set by the body reader).
  const contentType = String(req.soapContentType || req.get('content-type') || '');
  if (/^application\/soap\+xml\b/i.test(contentType)) {
    const action = /;\s*action\s*=\s*"?([^";]*)"?/i.exec(contentType)?.[1];
    return { version: '1.2', envNs: NS.soap12, prefix: 'env', action: action ?? null, mime: 'application/soap+xml' };
  }
  if (/^text\/xml\b/i.test(contentType)) {
    const raw = req.get('soapaction');
    return { version: '1.1', envNs: NS.soap11, prefix: 'soap', action: raw === undefined ? undefined : raw.trim().replace(/^"|"$/g, ''), mime: 'text/xml' };
  }
  return null;
}

export const actionOf = (service, opName) => `${service.namespace}/${opName}`;

export function envelope(binding, bodyXml) {
  const p = binding.prefix;
  return `<?xml version="1.0" encoding="utf-8"?>\n<${p}:Envelope xmlns:${p}="${binding.envNs}"><${p}:Body>${bodyXml}</${p}:Body></${p}:Envelope>\n`;
}

function faultEnvelope(binding, fault) {
  if (binding.version === '1.2') {
    const code = { Client: 'env:Sender', VersionMismatch: 'env:VersionMismatch' }[fault.code] || 'env:Receiver';
    return envelope(binding, `<env:Fault><env:Code><env:Value>${code}</env:Value></env:Code><env:Reason><env:Text xml:lang="en">${xmlEscape(fault.message)}</env:Text></env:Reason>${fault.detail ? `<env:Detail>${fault.detail}</env:Detail>` : ''}</env:Fault>`);
  }
  return envelope(binding, `<soap:Fault><faultcode>soap:${fault.code}</faultcode><faultstring>${xmlEscape(fault.message)}</faultstring>${fault.detail ? `<detail>${fault.detail}</detail>` : ''}</soap:Fault>`);
}

function sendFault(res, binding, fault) {
  const status = binding.version === '1.2' && fault.code !== 'Server' ? 400 : 500;
  res.status(status).type(`${binding.mime}; charset=utf-8`).send(faultEnvelope(binding, fault));
}

/** Throw the standard fault for a child element the operation does not define. */
export function expectOnly(parent, allowed) {
  for (const node of elements(parent)) {
    if (!allowed.includes(node.local)) {
      throw new SoapFault('Client', `Element '${node.local}' is not expected in ${parent.local}. Expected elements: ${allowed.join(', ')}.`);
    }
  }
}

/** Plain value of a simple child element ('' when absent); element content is refused. */
export function simpleValue(parent, local) {
  const node = child(parent, local);
  if (!node) return '';
  if (elements(node).length) throw new SoapFault('Client', `${local} must contain text, not elements.`);
  return textOf(node);
}

/**
 * The caller: a WS-Security UsernameToken (account name or e-mail and password, PasswordText) when the request
 * carries one; otherwise the signed-in session or API key. Failed sign-ins are written to the sync log.
 */
function authenticate(service, op, header, req) {
  const security = elements(header).find((n) => n.local === 'Security' && n.uri === NS.wsse);
  const token = security ? child(security, 'UsernameToken', NS.wsse) : null;
  if (token) {
    const username = textOf(child(token, 'Username', NS.wsse)).trim();
    const passwordNode = child(token, 'Password', NS.wsse);
    const type = attr(passwordNode, 'Type') || PASSWORD_TEXT;
    let reason = '';
    let user = null;
    if (!username) reason = 'No username in the UsernameToken';
    else if (!passwordNode) reason = 'No password in the UsernameToken';
    else if (type !== PASSWORD_TEXT) reason = 'Unsupported password type';
    else {
      const row = q.one('SELECT * FROM users WHERE handle = ? OR email = ?', username, username);
      if (row && verifyPassword(textOf(passwordNode), row.password_hash)) user = row;
      else reason = 'Unknown account or wrong password';
    }
    if (!user) {
      q.run('INSERT INTO sync_failures (service, operation, username, reason, client_ip) VALUES (?, ?, ?, ?, ?)',
        service.name, op.name, username.slice(0, 200), reason, String(req.ip || '').slice(0, 64));
      throw new SoapFault('Client', 'wsse:FailedAuthentication: The security token could not be authenticated or authorized.',
        `<wsse:FailedAuthentication xmlns:wsse="${NS.wsse}"/>`);
    }
    delete user.password_hash;
    return user;
  }
  if (req.user) return req.user;
  throw new SoapFault('Client', 'wsse:InvalidSecurity: A WS-Security header with a UsernameToken is required (or a signed-in session or API key).',
    `<wsse:InvalidSecurity xmlns:wsse="${NS.wsse}"/>`);
}

/** Handle one POST to a service endpoint. */
export function handleSoap(service, req, res) {
  const binding = bindingOf(req);
  if (!binding) {
    return res.status(415).type('text/plain').send(`${service.name} accepts SOAP 1.1 (Content-Type: text/xml and a SOAPAction header) or SOAP 1.2 (Content-Type: application/soap+xml). The WSDL is at ${service.path}?wsdl.\n`);
  }
  try {
    if (typeof req.body !== 'string' || !req.body.trim()) throw new SoapFault('Client', 'The request has no body.');
    let doc;
    try {
      doc = parseXml(req.body, { comments: Boolean(service.keepComments) });
    } catch (err) {
      if (err instanceof XmlError) throw new SoapFault('Client', `The request is not well-formed XML: ${err.message}`);
      throw err;
    }
    if (doc.local !== 'Envelope' || (doc.uri !== NS.soap11 && doc.uri !== NS.soap12)) throw new SoapFault('Client', 'The document is not a SOAP Envelope.');
    if (doc.uri !== binding.envNs) {
      throw new SoapFault('VersionMismatch', binding.version === '1.1'
        ? 'A SOAP 1.2 envelope was sent as text/xml. SOAP 1.2 requests use Content-Type: application/soap+xml.'
        : 'A SOAP 1.1 envelope was sent as application/soap+xml. SOAP 1.1 requests use Content-Type: text/xml.');
    }
    const header = child(doc, 'Header', doc.uri);
    const body = child(doc, 'Body', doc.uri);
    if (!body) throw new SoapFault('Client', 'The Envelope has no Body.');
    const opNode = elements(body)[0];
    if (!opNode) throw new SoapFault('Client', 'The Body is empty.');
    const op = opNode.uri === service.namespace ? service.operations.find((o) => o.name === opNode.local) : null;
    if (!op) throw new SoapFault('Client', `${service.name} has no operation {${opNode.uri}}${opNode.local}. The operations are described in ${service.path}?wsdl.`);
    if (op.bindings && !op.bindings.includes(binding.version)) {
      throw new SoapFault('Client', `${op.name} is only available on the SOAP ${op.bindings.join(' and ')} binding. The bindings are described in ${service.path}?wsdl.`);
    }
    const expected = actionOf(service, op.name);
    if (binding.version === '1.1' && binding.action === undefined) throw new SoapFault('Client', `The SOAPAction HTTP header is required for SOAP 1.1 (SOAPAction: "${expected}").`);
    if (binding.action && binding.action !== expected) throw new SoapFault('Client', `The action '${binding.action}' does not match the operation in the Body ('${expected}').`);
    const user = authenticate(service, op, header, req);
    const result = op.handler({ node: opNode, body, user, binding, service, req }) || '';
    res.status(200).type(`${binding.mime}; charset=utf-8`).send(envelope(binding, `<${op.name}Response xmlns="${service.namespace}">${result}</${op.name}Response>`));
  } catch (err) {
    if (err instanceof SoapFault) return sendFault(res, binding, err);
    console.error('[soap]', err);
    return sendFault(res, binding, new SoapFault('Server', 'The service could not process the request.'));
  }
}
