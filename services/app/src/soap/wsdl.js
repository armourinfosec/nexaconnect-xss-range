// WSDL 1.1 documents (document/literal, SOAP 1.1 and SOAP 1.2 bindings) and the sample requests shown on the
// service pages, generated from the service definitions in directory.js and calendar.js.
import { NS, xmlEscape } from './xml.js';
import { PASSWORD_TEXT, actionOf } from './envelope.js';

const doc = (text) => (text ? `<xs:annotation><xs:documentation>${xmlEscape(text)}</xs:documentation></xs:annotation>` : '');

function elementXml(e) {
  const occurs = `${e.min === 0 ? ' minOccurs="0"' : ''}${e.max ? ` maxOccurs="${e.max}"` : ''}`;
  if (e.type === 'xhtml') {
    return `<xs:element name="${e.name}"${occurs}>${doc(e.doc)}<xs:complexType mixed="true"><xs:sequence><xs:any namespace="${NS.xhtml}" processContents="lax" minOccurs="0" maxOccurs="unbounded"/></xs:sequence></xs:complexType></xs:element>`;
  }
  return `<xs:element name="${e.name}" type="${e.type}"${occurs}>${doc(e.doc)}</xs:element>`;
}

const sequence = (list) => `<xs:complexType><xs:sequence>${list.map(elementXml).join('')}</xs:sequence></xs:complexType>`;

export function wsdlFor(service, origin) {
  const ns = service.namespace;
  const location = `${origin}${service.path}`;
  const ops = service.operations;
  const types = [
    ...ops.flatMap((op) => [
      `<xs:element name="${op.name}">${sequence(op.input)}</xs:element>`,
      `<xs:element name="${op.name}Response">${sequence(op.output)}</xs:element>`
    ]),
    ...Object.entries(service.types).map(([name, list]) => `<xs:complexType name="${name}"><xs:sequence>${list.map(elementXml).join('')}</xs:sequence></xs:complexType>`)
  ].join('\n      ');
  const messages = ops.map((op) => `<wsdl:message name="${op.name}SoapIn"><wsdl:part name="parameters" element="tns:${op.name}"/></wsdl:message>
  <wsdl:message name="${op.name}SoapOut"><wsdl:part name="parameters" element="tns:${op.name}Response"/></wsdl:message>`).join('\n  ');
  const portOps = ops.map((op) => `<wsdl:operation name="${op.name}"><wsdl:documentation>${xmlEscape(op.doc)}</wsdl:documentation><wsdl:input message="tns:${op.name}SoapIn"/><wsdl:output message="tns:${op.name}SoapOut"/></wsdl:operation>`).join('\n    ');
  const onBinding = (p) => ops.filter((op) => !op.bindings || op.bindings.includes(p === 'soap' ? '1.1' : '1.2'));
  const bindingOps = (p) => onBinding(p).map((op) => `<wsdl:operation name="${op.name}"><${p}:operation soapAction="${actionOf(service, op.name)}" style="document"/><wsdl:input><${p}:body use="literal"/></wsdl:input><wsdl:output><${p}:body use="literal"/></wsdl:output></wsdl:operation>`).join('\n    ');
  return `<?xml version="1.0" encoding="utf-8"?>
<wsdl:definitions xmlns:wsdl="http://schemas.xmlsoap.org/wsdl/" xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/" xmlns:soap12="http://schemas.xmlsoap.org/wsdl/soap12/" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:tns="${ns}" targetNamespace="${ns}" name="${service.name}">
  <wsdl:documentation>${xmlEscape(service.description)} Authentication: a WS-Security UsernameToken (${PASSWORD_TEXT}) with your NexaConnect account name and password.</wsdl:documentation>
  <wsdl:types>
    <xs:schema targetNamespace="${ns}" elementFormDefault="qualified">
      ${types}
    </xs:schema>
  </wsdl:types>
  ${messages}
  <wsdl:portType name="${service.name}Soap">
    ${portOps}
  </wsdl:portType>
  <wsdl:binding name="${service.name}Soap" type="tns:${service.name}Soap">
    <soap:binding transport="http://schemas.xmlsoap.org/soap/http"/>
    ${bindingOps('soap')}
  </wsdl:binding>
  <wsdl:binding name="${service.name}Soap12" type="tns:${service.name}Soap">
    <soap12:binding transport="http://schemas.xmlsoap.org/soap/http"/>
    ${bindingOps('soap12')}
  </wsdl:binding>
  <wsdl:service name="${service.name}">
    <wsdl:port name="${service.name}Soap" binding="tns:${service.name}Soap"><soap:address location="${xmlEscape(location)}"/></wsdl:port>
    <wsdl:port name="${service.name}Soap12" binding="tns:${service.name}Soap12"><soap12:address location="${xmlEscape(location)}"/></wsdl:port>
  </wsdl:service>
</wsdl:definitions>
`;
}

const indent = (text, pad) => text.split('\n').map((l) => pad + l).join('\n');

/** Raw HTTP sample requests (SOAP 1.1 and 1.2) for an operation's service page. */
export function sampleRequests(service, op, host) {
  const security = (p) => `  <${p}:Header>
    <wsse:Security xmlns:wsse="${NS.wsse}">
      <wsse:UsernameToken>
        <wsse:Username>alex.rivera</wsse:Username>
        <wsse:Password Type="${PASSWORD_TEXT}">your password</wsse:Password>
      </wsse:UsernameToken>
    </wsse:Security>
  </${p}:Header>`;
  const body = (p, ns) => `<?xml version="1.0" encoding="utf-8"?>
<${p}:Envelope xmlns:${p}="${ns}">
${security(p)}
  <${p}:Body>
    <${op.name} xmlns="${service.namespace}">
${indent(op.sample.trim(), '      ')}
    </${op.name}>
  </${p}:Body>
</${p}:Envelope>`;
  return {
    soap11: `POST ${service.path} HTTP/1.1
Host: ${host}
Content-Type: text/xml; charset=utf-8
SOAPAction: "${actionOf(service, op.name)}"

${body('soap', NS.soap11)}`,
    soap12: `POST ${service.path} HTTP/1.1
Host: ${host}
Content-Type: application/soap+xml; charset=utf-8; action="${actionOf(service, op.name)}"

${body('soap12', NS.soap12)}`
  };
}
