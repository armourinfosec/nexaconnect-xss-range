// ContactExchange: partner contacts from the CRM. The current WSDL imports the legacy one (?wsdl=legacy), which
// still describes ImportVCard for the old CRM connector. Contacts are shown under Contacts.
import { q } from '../db/index.js';
import { isVulnerable } from '../lib/labs.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { child, el, xmlEscape } from './xml.js';
import { wsdlFor } from './wsdl.js';

const S = 'xs:string';
const NAMESPACE = 'urn:halcyon-logistics:contact-exchange:v2';

const plain = (field, value, max) => {
  if (value.length > max || /[<>]/.test(value)) throw new SoapFault('Client', `${field} must be plain text of at most ${max} characters.`);
  return value;
};

function insertContact(user, c, source) {
  return Number(q.run('INSERT INTO contacts (owner_id, full_name, organisation, email, phone, note, source) VALUES (?, ?, ?, ?, ?, ?, ?)',
    user.id, c.name.slice(0, 200), c.org.slice(0, 200), c.email.slice(0, 200), c.phone.slice(0, 60), c.note.slice(0, 500), source).lastInsertRowid);
}

/** Quoted-printable (RFC 2045): =XX bytes and = soft line breaks, as UTF-8. */
function decodeQuotedPrintable(value) {
  const bytes = [];
  const text = value.replace(/=\r?\n/g, '');
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(text.slice(i + 1, i + 3))) { bytes.push(parseInt(text.slice(i + 1, i + 3), 16)); i += 2; } else bytes.push(...Buffer.from(text[i], 'utf8'));
  }
  return Buffer.from(bytes).toString('utf8');
}

/** vCard 2.1/3.0: FN, ORG, EMAIL, TEL, NOTE; values with ENCODING=QUOTED-PRINTABLE are decoded. */
export function parseVCard(text) {
  const unfolded = String(text).replace(/\r\n/g, '\n').replace(/=\n/g, '=\n').replace(/\n[ \t]/g, '');
  const lines = unfolded.split('\n');
  if (!/^BEGIN:VCARD$/i.test(lines[0]?.trim() || '') || !lines.some((l) => /^END:VCARD$/i.test(l.trim()))) throw new SoapFault('Client', 'VCard must start with BEGIN:VCARD and end with END:VCARD.');
  const card = { name: '', org: '', email: '', phone: '', note: '' };
  const map = { FN: 'name', ORG: 'org', EMAIL: 'email', TEL: 'phone', NOTE: 'note' };
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (!m) continue;
    const [, name, params] = m;
    let value = m[3];
    const qp = /;(?:ENCODING=)?QUOTED-PRINTABLE/i.test(params);
    while (qp && value.endsWith('=') && i + 1 < lines.length) value = `${value}\n${lines[++i]}`;
    if (qp) value = decodeQuotedPrintable(value);
    const key = map[name.toUpperCase()];
    if (key && !card[key]) card[key] = value.replace(/;+$/, '').replace(/;/g, ' ').trim();
  }
  if (!card.name) throw new SoapFault('Client', 'The vCard has no FN (formatted name).');
  return card;
}

const CURRENT = [
  {
    name: 'AddContact',
    doc: 'Adds a partner contact to your contacts.',
    input: [{ name: 'Contact', type: 'tns:Contact' }],
    output: [{ name: 'ContactId', type: 'xs:int' }],
    sample: `<Contact>
  <FullName>Lena Hoff</FullName>
  <Organisation>Brightline Freight</Organisation>
  <Email>lena.hoff@brightline.test</Email>
  <Phone>+49 40 555 0144</Phone>
</Contact>`,
    handler({ node, user }) {
      expectOnly(node, ['Contact']);
      const c = child(node, 'Contact');
      if (!c) throw new SoapFault('Client', 'AddContact needs a Contact element.');
      expectOnly(c, ['FullName', 'Organisation', 'Email', 'Phone']);
      const card = {
        name: plain('FullName', simpleValue(c, 'FullName').trim(), 120), org: plain('Organisation', simpleValue(c, 'Organisation').trim(), 120),
        email: plain('Email', simpleValue(c, 'Email').trim(), 120), phone: plain('Phone', simpleValue(c, 'Phone').trim(), 40), note: ''
      };
      if (!card.name) throw new SoapFault('Client', 'FullName is required.');
      return el('ContactId', insertContact(user, card, 'soap'));
    }
  },
  {
    name: 'ListContacts',
    doc: 'Lists your contacts.',
    input: [],
    output: [{ name: 'Contacts', type: 'tns:ArrayOfContact' }],
    sample: '',
    handler({ node, user }) {
      expectOnly(node, []);
      const rows = q.all('SELECT * FROM contacts WHERE owner_id = ? ORDER BY id', user.id);
      return `<Contacts>${rows.map((c) => `<Contact>${el('ContactId', c.id)}${el('FullName', c.full_name)}${el('Organisation', c.organisation)}${el('Email', c.email)}${el('Phone', c.phone)}</Contact>`).join('')}</Contacts>`;
    }
  }
];

const LEGACY = [
  {
    name: 'ImportVCard',
    hidden: true,
    doc: 'Old CRM connector: imports one contact from a vCard (2.1 or 3.0). The vCard must be plain text.',
    input: [{ name: 'VCard', type: S, doc: 'The vCard text, BEGIN:VCARD to END:VCARD. FN, ORG, EMAIL, TEL and NOTE are read; ENCODING=QUOTED-PRINTABLE values are decoded.' }],
    output: [{ name: 'ContactId', type: 'xs:int' }],
    sample: '<VCard>BEGIN:VCARD\nVERSION:2.1\nFN:Lena Hoff\nORG:Brightline Freight\nEMAIL:lena.hoff@brightline.test\nEND:VCARD</VCard>',
    handler({ node, user }) {
      expectOnly(node, ['VCard']);
      const vcard = simpleValue(node, 'VCard');
      if (!vcard.trim() || vcard.length > 4000) throw new SoapFault('Client', 'VCard is required, at most 4000 characters.');
      let card;
      // #region lab:soap-ins-vcard-import
      if (isVulnerable('soap-ins-vcard-import')) {
        // VULNERABLE: "a vCard is plain text": the check looks at the vCard as it was sent; quoted-printable values
        // are decoded afterwards, when the card is read.
        if (/[<>]/.test(vcard)) throw new SoapFault('Client', 'VCard must be plain text.');
        card = parseVCard(vcard);
      } else {
        // SECURE: the card is read (and decoded) first, and the values that will be stored are checked.
        card = parseVCard(vcard);
        if (Object.values(card).some((v) => /[<>]/.test(v))) throw new SoapFault('Client', 'vCard values must be plain text.');
      }
      // #endregion lab:soap-ins-vcard-import
      return el('ContactId', insertContact(user, card, 'vcard'));
    }
  }
];

const TYPES = {
  Contact: [{ name: 'FullName', type: S }, { name: 'Organisation', type: S, min: 0 }, { name: 'Email', type: S, min: 0 }, { name: 'Phone', type: S, min: 0 }],
  ArrayOfContact: [{ name: 'Contact', type: 'tns:Contact', min: 0, max: 'unbounded' }]
};

export const contactService = {
  name: 'ContactExchange',
  path: '/soap/ContactExchange',
  namespace: NAMESPACE,
  description: 'Partner contacts from the Halcyon Logistics CRM.',
  types: TYPES,
  operations: [...CURRENT, ...LEGACY],
  wsdl(origin, query) {
    if (query.wsdl === 'legacy' || query.WSDL === 'legacy') {
      return wsdlFor({ ...contactService, name: 'ContactExchangeLegacy', description: 'Legacy operations of ContactExchange (old CRM connector).', types: {}, operations: LEGACY }, origin)
        .replace(/ContactExchangeLegacy" binding/g, 'ContactExchangeLegacy" binding');
    }
    return wsdlFor({ ...contactService, operations: CURRENT }, origin)
      .replace('<wsdl:types>', `<wsdl:import namespace="${NAMESPACE}" location="${xmlEscape(origin)}/soap/ContactExchange?wsdl=legacy"/>\n  <wsdl:types>`);
  }
};
