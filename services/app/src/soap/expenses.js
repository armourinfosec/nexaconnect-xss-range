// ExpenseSync: the Halcyon mobile app syncs expense claims with NexaConnect. Claims appear under Expenses as drafts;
// the member sends them for approval, and administrators review them under Administration › Approvals.
import { q } from '../db/index.js';
import { SoapFault, expectOnly, simpleValue } from './envelope.js';
import { child, el } from './xml.js';

const S = 'xs:string';
export const EXPENSE_CATEGORIES = ['Travel', 'Meals', 'Supplies', 'Software', 'Other'];

export const expenseService = {
  name: 'ExpenseSync',
  path: '/soap/ExpenseSync',
  namespace: 'urn:halcyon-logistics:expense-sync:v1',
  description: 'Expense claims from the Halcyon mobile app. Claims arrive as drafts; send them for approval under Expenses.',
  types: {
    Claim: [
      { name: 'Merchant', type: S, doc: 'Up to 80 characters; < and > are not allowed.' },
      { name: 'Amount', type: 'xs:decimal', doc: 'For example 42.50.' },
      { name: 'Currency', type: S, doc: 'EUR, GBP or USD.' },
      { name: 'SpentOn', type: 'xs:date' },
      { name: 'Category', type: S, doc: EXPENSE_CATEGORIES.join(', ') + '.' },
      { name: 'Note', type: S, min: 0, doc: 'Plain text, up to 200 characters.' }
    ],
    ArrayOfClaim: [{ name: 'Claim', type: 'tns:ClaimSummary', min: 0, max: 'unbounded' }],
    ClaimSummary: [{ name: 'ClaimId', type: 'xs:int' }, { name: 'Merchant', type: S }, { name: 'Amount', type: 'xs:decimal' }, { name: 'Currency', type: S }, { name: 'Status', type: S }]
  },
  operations: [
    {
      name: 'SubmitClaim',
      doc: 'Creates a draft expense claim for the caller.',
      input: [{ name: 'Claim', type: 'tns:Claim' }],
      output: [{ name: 'ClaimId', type: 'xs:int' }],
      sample: `<Claim>
  <Merchant>Rail Europe</Merchant>
  <Amount>128.50</Amount>
  <Currency>EUR</Currency>
  <SpentOn>2026-11-24</SpentOn>
  <Category>Travel</Category>
  <Note>Hamburg carrier visit</Note>
</Claim>`,
      handler({ node, user }) {
        expectOnly(node, ['Claim']);
        const c = child(node, 'Claim');
        if (!c) throw new SoapFault('Client', 'SubmitClaim needs a Claim element.');
        expectOnly(c, ['Merchant', 'Amount', 'Currency', 'SpentOn', 'Category', 'Note']);
        const merchant = simpleValue(c, 'Merchant').trim();
        if (!merchant || merchant.length > 80 || /[<>]/.test(merchant)) throw new SoapFault('Client', 'Merchant is required: up to 80 characters, without < or >.');
        const amount = simpleValue(c, 'Amount').trim();
        if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(amount)) throw new SoapFault('Client', 'Amount must be a positive amount such as 42.50.');
        const currency = simpleValue(c, 'Currency').trim().toUpperCase();
        if (!['EUR', 'GBP', 'USD'].includes(currency)) throw new SoapFault('Client', 'Currency must be EUR, GBP or USD.');
        const spentOn = simpleValue(c, 'SpentOn').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) throw new SoapFault('Client', 'SpentOn must be an xs:date such as 2026-11-24.');
        const category = simpleValue(c, 'Category').trim();
        if (!EXPENSE_CATEGORIES.includes(category)) throw new SoapFault('Client', `Category must be one of: ${EXPENSE_CATEGORIES.join(', ')}.`);
        const note = simpleValue(c, 'Note').trim();
        if (note.length > 200 || /[<>]/.test(note)) throw new SoapFault('Client', 'Note must be plain text of at most 200 characters.');
        const id = Number(q.run('INSERT INTO expense_claims (user_id, merchant, amount_cents, currency, spent_on, category, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
          user.id, merchant, Math.round(Number(amount) * 100), currency, spentOn, category, note).lastInsertRowid);
        return el('ClaimId', id);
      }
    },
    {
      name: 'ListClaims',
      doc: 'Lists the caller\'s claims.',
      input: [],
      output: [{ name: 'Claims', type: 'tns:ArrayOfClaim' }],
      sample: '',
      handler({ node, user }) {
        expectOnly(node, []);
        const rows = q.all('SELECT * FROM expense_claims WHERE user_id = ? ORDER BY id', user.id);
        return `<Claims>${rows.map((r) => `<Claim>${el('ClaimId', r.id)}${el('Merchant', r.merchant)}${el('Amount', (r.amount_cents / 100).toFixed(2))}${el('Currency', r.currency)}${el('Status', r.status)}</Claim>`).join('')}</Claims>`;
      }
    }
  ]
};
