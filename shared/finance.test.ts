import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  invoiceKeyFor, invoiceDates, splitInstallments, buildInstallments, cardInvoices, cardUsage,
  accountBalances, summarize, nextOccurrenceAfter, parseMoney, cardDebtAt,
  type Tx, type Card, type Installment, type Account,
} from './finance.ts';

const card: Card = { id: 1, name: 'Nu', issuer: 'Nubank', brand: 'Mastercard', last4: null, credit_limit: 500000, closing_day: 3, due_day: 10, pay_account_id: 1, color: '#000', is_primary: 1, is_demo: 0 };
const acc: Account = { id: 1, name: 'Conta', institution: 'X', type: 'checking', currency: 'BRL', initial_balance: 100000, color: '#000', is_demo: 0, created_at: '', updated_at: '' };
let nextId = 1;
const tx = (p: Partial<Tx>): Tx => ({ id: nextId++, type: 'expense', description: 't', amount: 0, date: '2027-01-01', category_id: null, account_id: null, to_account_id: null, card_id: null, installments: 1, invoice_key: null, refund_of: null, recurring_id: null, recurring_date: null, external_id: null, notes: '', is_demo: 0, created_at: '', ...p });

test('fatura: compra antes do fechamento entra no mês; no dia do fechamento vai para a próxima', () => {
  assert.equal(invoiceKeyFor('2027-01-02', 3, 10), '2027-01');
  assert.equal(invoiceKeyFor('2027-01-03', 3, 10), '2027-02');
  assert.equal(invoiceKeyFor('2027-01-10', 25, 5), '2027-02');
  assert.equal(invoiceKeyFor('2027-01-26', 25, 5), '2027-03');
  assert.equal(invoiceKeyFor('2027-02-27', 31, 8), '2027-03');
  assert.equal(invoiceKeyFor('2027-02-28', 31, 8), '2027-04');
  assert.deepEqual(invoiceDates('2027-02', 25, 5), { start: '2026-12-25', closing: '2027-01-25', due: '2027-02-05' });
});

test('parcelamento: soma exata e centavos na primeira parcela', () => {
  assert.deepEqual(splitInstallments(120000, 6), [20000, 20000, 20000, 20000, 20000, 20000]);
  const p = splitInstallments(10000, 3);
  assert.deepEqual(p, [3334, 3333, 3333]);
  assert.equal(p.reduce((a, b) => a + b), 10000);
  const inst = buildInstallments(120000, '2027-01-02', 6, card);
  assert.equal(inst[0].invoice_key, '2027-01');
  assert.equal(inst[5].invoice_key, '2027-06');
});

test('compra no cartão: conta como despesa, não mexe no saldo, consome limite; pagamento não duplica despesa', () => {
  const purchase = tx({ type: 'expense', amount: 120000, date: '2027-01-02', card_id: 1, installments: 6 });
  const installments: Installment[] = buildInstallments(purchase.amount, purchase.date, 6, card).map((i, k) => ({ ...i, id: k + 1, transaction_id: purchase.id, card_id: 1 }));
  const payment = tx({ type: 'invoice_payment', amount: 20000, date: '2027-01-09', card_id: 1, account_id: 1, invoice_key: '2027-01' });
  const debit = tx({ type: 'expense', amount: 5000, date: '2027-01-05', account_id: 1 });
  const salary = tx({ type: 'income', amount: 300000, date: '2027-01-05', account_id: 1 });
  const data = { accounts: [acc], transactions: [purchase, payment, debit, salary], installments };

  const bal = accountBalances(data, '2027-01-31').get(1);
  assert.equal(bal, 100000 + 300000 - 5000 - 20000);

  const s = summarize(data, '2027-01-01', '2027-01-31');
  assert.equal(s.expense, 125000);
  assert.equal(s.credit, 120000);
  assert.equal(s.debit, 5000);
  assert.equal(s.income, 300000);

  const usage = cardUsage(card, data);
  assert.equal(usage.used, 100000);
  assert.equal(usage.available, 400000);

  const invs = cardInvoices(card, data, '2027-01-09');
  const jan = invs.find((i) => i.key === '2027-01')!;
  assert.equal(jan.status, 'paid');
  assert.equal(invs.find((i) => i.key === '2027-02')!.status, 'open');
  assert.equal(invs.find((i) => i.key === '2027-03')!.status, 'future');
  assert.equal(cardDebtAt(data, '2027-01-31'), 100000);
});

test('status da fatura: fechada aguardando pagamento e vencida, pagamento parcial', () => {
  const p = tx({ type: 'expense', amount: 10000, date: '2027-01-01', card_id: 1 });
  const installments: Installment[] = [{ id: 1, transaction_id: p.id, card_id: 1, number: 1, total: 1, amount: 10000, invoice_key: '2027-01' }];
  const partial = tx({ type: 'invoice_payment', amount: 4000, date: '2027-01-05', card_id: 1, account_id: 1, invoice_key: '2027-01' });
  let inv = cardInvoices(card, { installments, transactions: [p] }, '2027-01-05').find((i) => i.key === '2027-01')!;
  assert.equal(inv.status, 'closed');
  inv = cardInvoices(card, { installments, transactions: [p, partial] }, '2027-01-11').find((i) => i.key === '2027-01')!;
  assert.equal(inv.status, 'overdue');
  assert.equal(inv.remaining, 6000);
});

test('fatura paga com o total informado pelo banco: quitada, sem crédito falso para as seguintes', () => {
  const a = tx({ type: 'expense', amount: 6000, date: '2026-12-20', card_id: 1 }), b = tx({ type: 'expense', amount: 5000, date: '2027-01-20', card_id: 1 });
  const installments: Installment[] = [
    { id: 1, transaction_id: a.id, card_id: 1, number: 1, total: 1, amount: 6000, invoice_key: '2027-01' },
    { id: 2, transaction_id: b.id, card_id: 1, number: 1, total: 1, amount: 5000, invoice_key: '2027-02' },
  ];
  const pay = tx({ type: 'invoice_payment', amount: 10000, date: '2027-01-10', card_id: 1, account_id: 1, invoice_key: '2027-01' });
  const data = { installments, transactions: [a, b, pay], card_invoices: [{ card_id: 1, invoice_key: '2027-01', closing_date: null, due_date: '2027-01-10', bank_total: 10000 }] };
  const invs = cardInvoices(card, data, '2027-02-04');
  assert.equal(invs.find((i) => i.key === '2027-01')!.status, 'paid');
  const feb = invs.find((i) => i.key === '2027-02')!;
  assert.deepEqual([feb.carried, feb.remaining, feb.status], [0, 5000, 'closed']);
  assert.equal(cardUsage(card, data, invs).used, 5000);
  const old = cardInvoices(card, { ...data, card_invoices: [] }, '2027-02-04');
  assert.equal(old.find((i) => i.key === '2027-02')!.remaining, 1000);
});

test('sempre há uma fatura aberta, mesmo quando as datas reais discordam da configuração do cartão', () => {
  const c = { ...card, closing_day: 13, due_day: 20 };
  const data = { installments: [], transactions: [], card_invoices: [{ card_id: 1, invoice_key: '2026-12', closing_date: '2026-11-23', due_date: '2026-12-01' }] };
  const invs = cardInvoices(c, data, '2026-12-01');
  const open = invs.filter((i) => i.status === 'open');
  assert.equal(open.length, 1);
  assert.equal(open[0].key, '2027-01');
  assert.equal(invs.find((i) => i.key === '2026-12')!.status, 'paid');
});

test('transferência não é receita nem despesa; estorno abate a despesa', () => {
  const acc2: Account = { ...acc, id: 2, initial_balance: 0 };
  const t = tx({ type: 'transfer', amount: 30000, date: '2027-01-02', account_id: 1, to_account_id: 2 });
  const e = tx({ type: 'expense', amount: 8000, date: '2027-01-02', account_id: 1 });
  const r = tx({ type: 'refund', amount: 3000, date: '2027-01-03', account_id: 1, refund_of: e.id });
  const data = { accounts: [acc, acc2], transactions: [t, e, r], installments: [] };
  const bal = accountBalances(data, '2027-01-31');
  assert.equal(bal.get(1), 100000 - 30000 - 8000 + 3000);
  assert.equal(bal.get(2), 30000);
  const s = summarize(data, '2027-01-01', '2027-01-31');
  assert.equal(s.income, 0);
  assert.equal(s.expense, 5000);
});

test('saldo ignora lançamentos agendados (data futura)', () => {
  const data = { accounts: [acc], transactions: [tx({ type: 'expense', amount: 1000, date: '2027-02-01', account_id: 1 })], installments: [] };
  assert.equal(accountBalances(data, '2027-01-31').get(1), 100000);
});

test('recorrência mensal mantém o dia original sem deslizar', () => {
  const r = { start_date: '2027-01-31', frequency: 'monthly' as const, interval_days: null };
  assert.equal(nextOccurrenceAfter(r, '2027-01-31'), '2027-02-28');
  assert.equal(nextOccurrenceAfter(r, '2027-02-28'), '2027-03-31');
  assert.equal(nextOccurrenceAfter({ ...r, frequency: 'weekly' }, '2027-01-31'), '2027-02-07');
});

test('parseMoney aceita formatos brasileiros', () => {
  assert.equal(parseMoney('1.200,50'), 120050);
  assert.equal(parseMoney('1200,5'), 120050);
  assert.equal(parseMoney('1200.50'), 120050);
  assert.equal(parseMoney('1.200'), 120000);
  assert.equal(parseMoney('R$ 30'), 3000);
  assert.equal(parseMoney('0,1'), 10);
  assert.equal(parseMoney('abc'), null);
  assert.equal(parseMoney(''), null);
});
