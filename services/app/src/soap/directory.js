// DirectorySync: the legacy HR directory service (SOAP). The HR system and the CRM export push directory notes,
// partner contacts and profile cards through it; the Directory page and profile pages show what it stores.
import { q } from '../db/index.js';
import { isVulnerable } from '../lib/labs.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { child, childrenNamed, el, textOf } from './xml.js';

const S = 'xs:string';

function plainText(field, value, max) {
  const text = String(value ?? '').trim();
  if (text.length > max) throw new SoapFault('Client', `${field} must be at most ${max} characters.`);
  if (/[<>]/.test(text)) throw new SoapFault('Client', `${field} must be plain text (no < or >).`);
  return text;
}

function limited(field, value, max) {
  const text = String(value ?? '').trim();
  if (text.length > max) throw new SoapFault('Client', `${field} must be at most ${max} characters.`);
  return text;
}

// #region lab:soap-note-cdata
// Directory notes are plain text. The Directory page relies on this check and prints notes as they are stored.
function checkedNote(noteNode) {
  if (elementsIn(noteNode)) throw new SoapFault('Client', 'Note must contain text, not elements.');
  if (isVulnerable('soap-note-cdata')) {
    // VULNERABLE: the check looks at the text nodes the parser reported. A CDATA section is reported as its own
    // node type, so markup inside <![CDATA[ … ]]> is never checked — but it is part of the stored value.
    const checked = noteNode.children.filter((n) => n.type === 'text').map((n) => n.value).join('');
    if (/[<>]/.test(checked)) throw new SoapFault('Client', 'Note must be plain text (no < or >).');
    return textOf(noteNode).trim().slice(0, 280);
  }
  // SECURE: check the element's whole value — text and CDATA alike, after the parser has decoded it.
  return plainText('Note', textOf(noteNode), 280);
}
// #endregion lab:soap-note-cdata

function elementsIn(node) {
  return node.children.some((n) => n.type === 'element');
}

function contactXml(user) {
  const note = q.one('SELECT note FROM directory_notes WHERE user_id = ?', user.id)?.note;
  const card = q.one('SELECT office FROM profile_cards WHERE user_id = ?', user.id);
  return `<Contact>${el('Handle', user.handle)}${el('Name', user.full_name)}${el('Title', user.job_title)}${el('Department', user.department)}${el('Email', user.email)}${el('Phone', user.phone || '')}${el('Office', card?.office || '')}${el('Note', note || '')}</Contact>`;
}

export const directoryService = {
  name: 'DirectorySync',
  path: '/soap/DirectorySync',
  namespace: 'urn:halcyon-logistics:directory-sync:v3',
  description: 'Legacy HR directory sync for Halcyon Logistics: member contact details, directory notes, partner contacts from the CRM export, and profile cards.',
  types: {
    ContactInfo: [
      { name: 'Handle', type: S }, { name: 'Name', type: S }, { name: 'Title', type: S }, { name: 'Department', type: S },
      { name: 'Email', type: S }, { name: 'Phone', type: S }, { name: 'Office', type: S }, { name: 'Note', type: S }
    ],
    ArrayOfPartnerContact: [{ name: 'Contact', type: 'tns:PartnerContact', min: 0, max: 'unbounded' }],
    PartnerContact: [
      { name: 'Name', type: S, doc: 'Plain text, up to 120 characters.' },
      { name: 'Company', type: S, min: 0 }, { name: 'Email', type: S, min: 0 }, { name: 'Phone', type: S, min: 0 },
      { name: 'Extensions', type: 'tns:ArrayOfExtension', min: 0, doc: 'Extra CRM fields, shown on the contact card (up to 8).' }
    ],
    ArrayOfExtension: [{ name: 'Extension', type: 'tns:Extension', min: 0, max: 'unbounded' }],
    Extension: [{ name: 'Label', type: S }, { name: 'Value', type: S }]
  },
  operations: [
    {
      name: 'GetContact',
      doc: 'Returns a member\'s directory entry.',
      input: [{ name: 'Handle', type: S, doc: 'Account name, for example priya.shah' }],
      output: [{ name: 'Contact', type: 'tns:ContactInfo' }],
      sample: '<Handle>priya.shah</Handle>',
      handler({ node }) {
        expectOnly(node, ['Handle']);
        const handle = simpleValue(node, 'Handle').trim();
        const user = q.one('SELECT * FROM users WHERE handle = ?', handle);
        if (!user) throw new SoapFault('Client', `No member with the handle '${handle}'.`);
        return contactXml(user);
      }
    },
    {
      name: 'UpdateDirectoryNote',
      doc: 'Sets the caller\'s directory note, shown on the Directory page. Plain text, up to 280 characters.',
      input: [{ name: 'Note', type: S, doc: 'Plain text, up to 280 characters.' }],
      output: [{ name: 'UpdatedAt', type: 'xs:dateTime' }],
      sample: '<Note>Office hours Tue and Thu 14:00-15:00.</Note>',
      handler({ node, user }) {
        expectOnly(node, ['Note']);
        const noteNode = child(node, 'Note');
        if (!noteNode) throw new SoapFault('Client', 'UpdateDirectoryNote needs a Note element.');
        const note = checkedNote(noteNode);
        q.run(`INSERT INTO directory_notes (user_id, note, updated_at) VALUES (?, ?, datetime('now'))
               ON CONFLICT(user_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`, user.id, note);
        return el('UpdatedAt', new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
      }
    },
    {
      name: 'SyncContacts',
      doc: 'Replaces the partner contacts the caller has synced from the CRM. Up to 50 contacts per call.',
      input: [{ name: 'Contacts', type: 'tns:ArrayOfPartnerContact' }],
      output: [{ name: 'Synced', type: 'xs:int' }],
      sample: `<Contacts>
  <Contact>
    <Name>Ingrid Solberg</Name>
    <Company>Nordlys Freight AS</Company>
    <Email>ingrid.solberg@nordlys-freight.test</Email>
    <Phone>+47 22 55 01 88</Phone>
    <Extensions>
      <Extension><Label>Account</Label><Value>Enterprise</Value></Extension>
    </Extensions>
  </Contact>
</Contacts>`,
      handler({ node, user }) {
        expectOnly(node, ['Contacts']);
        const list = child(node, 'Contacts');
        if (!list) throw new SoapFault('Client', 'SyncContacts needs a Contacts element.');
        expectOnly(list, ['Contact']);
        const contacts = childrenNamed(list, 'Contact');
        if (contacts.length > 50) throw new SoapFault('Client', 'At most 50 contacts per call.');
        const rows = contacts.map((c, i) => {
          expectOnly(c, ['Name', 'Company', 'Email', 'Phone', 'Extensions']);
          const name = plainText(`Contact[${i + 1}]/Name`, simpleValue(c, 'Name'), 120);
          if (!name) throw new SoapFault('Client', `Contact[${i + 1}]/Name is required.`);
          const extNode = child(c, 'Extensions');
          if (extNode) expectOnly(extNode, ['Extension']);
          const extensions = extNode ? childrenNamed(extNode, 'Extension') : [];
          if (extensions.length > 8) throw new SoapFault('Client', `Contact[${i + 1}] has more than 8 extensions.`);
          return {
            name,
            company: plainText(`Contact[${i + 1}]/Company`, simpleValue(c, 'Company'), 120),
            email: plainText(`Contact[${i + 1}]/Email`, simpleValue(c, 'Email'), 120),
            phone: plainText(`Contact[${i + 1}]/Phone`, simpleValue(c, 'Phone'), 40),
            extensions: extensions.map((x, j) => {
              expectOnly(x, ['Label', 'Value']);
              return { label: limited(`Extension[${j + 1}]/Label`, simpleValue(x, 'Label'), 60), value: limited(`Extension[${j + 1}]/Value`, simpleValue(x, 'Value'), 200) };
            })
          };
        });
        q.run('DELETE FROM partner_contacts WHERE owner_id = ?', user.id);
        for (const r of rows) {
          q.run('INSERT INTO partner_contacts (owner_id, name, company, email, phone, extensions_json) VALUES (?, ?, ?, ?, ?, ?)',
            user.id, r.name, r.company, r.email, r.phone, JSON.stringify(r.extensions));
        }
        return el('Synced', rows.length);
      }
    },
    {
      name: 'UpdateProfileCard',
      doc: 'Sets the directory fields on the caller\'s profile card.',
      input: [
        { name: 'Headline', type: S, min: 0, doc: 'Plain text, up to 80 characters.' },
        { name: 'Pronouns', type: S, min: 0, doc: 'Plain text, up to 30 characters.' },
        { name: 'Office', type: S, min: 0, doc: 'Plain text, up to 80 characters.' }
      ],
      output: [{ name: 'UpdatedAt', type: 'xs:dateTime' }],
      sample: '<Headline>Design systems and the driver app</Headline>\n<Pronouns></Pronouns>\n<Office>Lisbon office, 2nd floor</Office>',
      handler({ node, user }) {
        // #region lab:soap-fault-hidden-element
        let cardHtml;
        if (isVulnerable('soap-fault-hidden-element')) {
          // VULNERABLE: the operation still accepts CardHtml, the pre-rendered badge the old HR system pushed. It
          // was left out of the WSDL, but every caller can send it, and the React profile card renders it as HTML.
          expectOnly(node, ['Headline', 'Pronouns', 'Office', 'CardHtml']);
          cardHtml = simpleValue(node, 'CardHtml').slice(0, 4000);
        } else {
          // SECURE: the operation takes the three documented text fields only; the card renders text only.
          expectOnly(node, ['Headline', 'Pronouns', 'Office']);
          cardHtml = '';
        }
        // #endregion lab:soap-fault-hidden-element
        const headline = plainText('Headline', simpleValue(node, 'Headline'), 80);
        const pronouns = plainText('Pronouns', simpleValue(node, 'Pronouns'), 30);
        const office = plainText('Office', simpleValue(node, 'Office'), 80);
        q.run(`INSERT INTO profile_cards (user_id, headline, pronouns, office, card_html, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
               ON CONFLICT(user_id) DO UPDATE SET headline = excluded.headline, pronouns = excluded.pronouns, office = excluded.office,
               card_html = excluded.card_html, updated_at = excluded.updated_at`, user.id, headline, pronouns, office, cardHtml);
        return el('UpdatedAt', new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'));
      }
    }
  ]
};
