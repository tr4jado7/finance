import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FINANCE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-test-'));
const db = await import('./db.ts');
const ledger = await import('./ledger.ts');
const seed = await import('./seed.ts');
const backup = await import('./backup.ts');
const F = await import('../shared/finance.ts');

let acc1 = 0, acc2 = 0, card = 0;
const count = (sql: string, ...p: (string | number)[]) => (db.get<{ n: number }>(sql, ...p))!.n;

before(() => {
  db.migrate();
  seed.initialize();
  seed.clearDemo();
  acc1 = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('A','checking',100000)").lastInsertRowid);
  acc2 = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('B','savings',0)").lastInsertRowid);
  card = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'Cartão', 500000, 3, 10, acc1).lastInsertRowid);
});

test('dados demo foram removidos e categorias mantidas', () => {
  assert.equal(count('SELECT COUNT(*) n FROM transactions'), 0);
  assert.ok(count('SELECT COUNT(*) n FROM categories') >= 21);
});

test('compra parcelada, pagamento de fatura e limite', () => {
  const id = ledger.saveTransaction({ type: 'expense', description: 'TV', amount: 120000, date: '2027-01-02', card_id: card, installments: 6 });
  assert.equal(count('SELECT COUNT(*) n FROM credit_card_installments WHERE transaction_id = ?', id), 6);
  ledger.saveTransaction({ type: 'expense', description: 'TV', amount: 90000, date: '2027-01-02', card_id: card, installments: 3 }, id);
  assert.equal(count('SELECT COUNT(*) n FROM credit_card_installments WHERE transaction_id = ?', id), 3);
  ledger.saveTransaction({ type: 'invoice_payment', description: 'Pagamento', amount: 30000, date: '2027-01-09', card_id: card, account_id: acc1, invoice_key: '2027-01' });
  const data = ledger.loadData();
  const c = data.cards[0];
  assert.equal(F.cardUsage(c, data).used, 60000);
  assert.equal(F.accountBalances(data, '2027-12-31').get(acc1), 70000);
  assert.equal(F.summarize(data, '2027-01-01', '2027-01-31').expense, 90000);
});

test('regras de validação', () => {
  assert.throws(() => ledger.saveTransaction({ type: 'transfer', description: 'x', amount: 100, date: '2027-01-01', account_id: acc1, to_account_id: acc1 }), /diferentes/);
  assert.throws(() => ledger.saveTransaction({ type: 'income', description: 'x', amount: 100, date: '2027-01-01' }), /conta/);
  assert.throws(() => ledger.saveTransaction({ type: 'expense', description: 'x', amount: -5, date: '2027-01-01', account_id: acc1 }));
  assert.throws(() => ledger.saveTransaction({ type: 'invoice_payment', description: 'x', amount: 100, date: '2027-01-01', account_id: acc1 }), /fatura/);
});

test('transferência mexe só nos saldos; estorno ajusta compra original', () => {
  ledger.saveTransaction({ type: 'transfer', description: 'Reserva', amount: 20000, date: '2027-01-05', account_id: acc1, to_account_id: acc2 });
  const buy = ledger.saveTransaction({ type: 'expense', description: 'Fone', amount: 10000, date: '2027-01-05', card_id: card });
  assert.throws(() => ledger.saveTransaction({ type: 'refund', description: 'Estorno', amount: 10001, date: '2027-01-06', refund_of: buy }), /maior/);
  ledger.saveTransaction({ type: 'refund', description: 'Estorno', amount: 4000, date: '2027-01-06', refund_of: buy });
  const data = ledger.loadData();
  const s = F.summarize(data, '2027-01-01', '2027-01-31');
  assert.equal(s.income, 0);
  assert.equal(s.expense, 90000 + 10000 - 4000);
  assert.equal(F.accountBalances(data, '2027-12-31').get(acc2), 20000);
  assert.equal(F.cardUsage(data.cards[0], data).used, 60000 + 10000 - 4000);
  ledger.deleteTransaction(buy);
  assert.equal(count('SELECT COUNT(*) n FROM transactions WHERE refund_of = ?', buy), 0);
  assert.equal(count('SELECT COUNT(*) n FROM credit_card_installments WHERE transaction_id = ?', buy), 0);
});

test('recorrência não duplica ao rodar de novo (reinício do app)', () => {
  const r = Number(db.run("INSERT INTO recurring_transactions (name, type, amount, account_id, frequency, start_date, next_date) VALUES ('Aluguel','expense',150000,?,'monthly','2027-01-08','2027-01-08')", acc1).lastInsertRowid);
  assert.equal(ledger.runRecurring('2027-03-10'), 3);
  assert.equal(ledger.runRecurring('2027-03-10'), 0);
  db.run("UPDATE recurring_transactions SET next_date = '2027-01-08' WHERE id = ?", r);
  assert.equal(ledger.runRecurring('2027-03-10'), 0);
  assert.equal(count('SELECT COUNT(*) n FROM transactions WHERE recurring_id = ?', r), 3);
});

test('importação evita duplicidade com manual e com importação anterior', () => {
  ledger.saveTransaction({ type: 'expense', description: 'Padaria manual', amount: 1590, date: '2027-02-10', account_id: acc1 });
  const rows = [
    { date: '2027-02-11', description: 'PADARIA X', amount: -1590 },
    { date: '2027-02-12', description: 'Café', amount: -800 },
    { date: '2027-02-12', description: 'Café', amount: -800 },
    { date: '2027-02-15', description: 'Pix recebido', amount: 5000 },
  ];
  assert.deepEqual(ledger.importTransactions({ account_id: acc1, card_id: null, rows }), { imported: 3, duplicates: 1, ignored: 0 });
  assert.deepEqual(ledger.importTransactions({ account_id: acc1, card_id: null, rows }), { imported: 0, duplicates: 4, ignored: 0 });
});

test('importação: aplicação/resgate viram transferência e fatura vira pagamento (sem despesa)', () => {
  const before = F.summarize(ledger.loadData(), '2027-04-01', '2027-04-30');
  ledger.saveTransaction({ type: 'expense', description: 'Compra de março', amount: 30000, date: '2027-03-10', card_id: card });
  const r = ledger.importTransactions({ account_id: acc1, card_id: null, rows: [
    { date: '2027-04-02', description: 'Aplicação — CDB', amount: -50000, transfer_account_id: acc2 },
    { date: '2027-04-03', description: 'Resgate — CDB', amount: 20000, transfer_account_id: acc2 },
    { date: '2027-04-09', description: 'Pagamento efetuado — Fatura', amount: -30000, pay_card_id: card },
  ] });
  assert.equal(r.imported, 3);
  const data = ledger.loadData();
  const s = F.summarize(data, '2027-04-01', '2027-04-30');
  assert.equal(s.income, before.income);
  assert.equal(s.expense, before.expense);
  const pay = data.transactions.find((t) => t.description === 'Pagamento efetuado — Fatura')!;
  assert.equal(pay.type, 'invoice_payment');
  assert.equal(pay.invoice_key, '2027-04');
  const tr = data.transactions.filter((t) => t.type === 'transfer' && t.description.includes('CDB'));
  assert.deepEqual(tr.map((t) => [t.account_id, t.to_account_id]).sort(), [[acc1, acc2], [acc2, acc1]].sort());
});

test('fatura PDF: parcela k/N vira uma compra em N vezes nas faturas certas e não duplica no mês seguinte', () => {
  const item = { date: '2028-09-05', description: 'LOJA X', amount: 10000, installment: { number: 3, total: 5 } };
  const single = { date: '2028-11-23', description: 'IOF INTERNACIONAL', amount: 385, installment: null };
  assert.deepEqual(ledger.importInvoice({ card_id: card, invoice_key: '2028-12', items: [item, single] }), { imported: 2, duplicates: 0, refunds: 0, unmatched: [] });
  const tx = db.get<{ id: number; amount: number; installments: number }>("SELECT * FROM transactions WHERE description = 'LOJA X'")!;
  assert.equal(tx.amount, 50000);
  assert.equal(tx.installments, 5);
  const keys = () => db.all<{ invoice_key: string }>('SELECT invoice_key FROM credit_card_installments WHERE transaction_id = ? ORDER BY number', tx.id).map((r) => r.invoice_key);
  assert.deepEqual(keys(), ['2028-10', '2028-11', '2028-12', '2029-01', '2029-02']);
  assert.equal(db.get<{ k: string }>("SELECT i.invoice_key k FROM credit_card_installments i JOIN transactions t ON t.id = i.transaction_id WHERE t.description = 'IOF INTERNACIONAL'")!.k, '2028-12');
  assert.deepEqual(ledger.importInvoice({ card_id: card, invoice_key: '2029-01', items: [{ ...item, installment: { number: 4, total: 5 } }] }), { imported: 0, duplicates: 1, refunds: 0, unmatched: [] });
  ledger.saveTransaction({ type: 'expense', description: 'Loja X (moto)', amount: 50000, date: '2028-09-05', card_id: card, installments: 5 }, tx.id);
  assert.deepEqual(keys(), ['2028-10', '2028-11', '2028-12', '2029-01', '2029-02']);
});

test('fatura PDF com parcelas antecipadas: várias parcelas da mesma compra na mesma fatura viram uma compra só', () => {
  const c4 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C4', 900000, 23, 1, acc1).lastInsertRowid);
  type Item = { date: string; description: string; amount: number; installment: { number: number; total: number } | null };
  const p = (number: number): Item => ({ date: '2032-08-27', description: 'MERCADOLIVRE*MERCADOL', amount: 6540, installment: { number, total: 10 } });
  const ride: Item = { date: '2032-08-27', description: 'DL*99 Ride', amount: 374, installment: null };
  const items = [1, 2, 10, 9, 3, 8, 4, 7, 6, 5].map(p).concat([ride, ride]);
  assert.deepEqual(ledger.importInvoice({ card_id: c4, invoice_key: '2032-10', items }), { imported: 3, duplicates: 0, refunds: 0, unmatched: [] });
  const tx = db.all<{ id: number; amount: number }>("SELECT id, amount FROM transactions WHERE card_id = ? AND description = 'MERCADOLIVRE*MERCADOL'", c4);
  assert.equal(tx.length, 1);
  assert.equal(tx[0].amount, 65400);
  const keys = db.all<{ k: string }>('SELECT DISTINCT invoice_key k FROM credit_card_installments WHERE transaction_id = ?', tx[0].id).map((r) => r.k);
  assert.deepEqual(keys, ['2032-10']);
  assert.deepEqual(ledger.importInvoice({ card_id: c4, invoice_key: '2032-10', items }), { imported: 0, duplicates: 3, refunds: 0, unmatched: [] });
});

test('fatura PDF com compra parcelada estornada: parcelas antecipadas + crédito do estorno se anulam', () => {
  const c5 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C5', 900000, 23, 1, acc1).lastInsertRowid);
  const parcel = (number: number) => ({ date: '2033-08-27', description: 'MERCADOLIVRE*MERCADOL', amount: 6540, installment: { number, total: 10 }, credit: false });
  const items = [...Array.from({ length: 10 }, (_, i) => parcel(i + 1)),
    { date: '2033-08-26', description: 'ACADEMIA', amount: 15990, installment: null, credit: false },
    { date: '2033-09-02', description: 'MERCADOLIVRE*MERCADOL', amount: 65400, installment: { number: 1, total: 10 }, credit: true },
    { date: '2033-09-03', description: 'LOJA SEM COMPRA', amount: 1000, installment: null, credit: true }];
  const r = ledger.importInvoice({ card_id: c5, invoice_key: '2033-10', items });
  assert.deepEqual(r, { imported: 2, duplicates: 0, refunds: 1, unmatched: ['LOJA SEM COMPRA'] });
  const d = ledger.loadData();
  const inv = F.cardInvoices(d.cards.find((c) => c.id === c5)!, d, '2033-10-10').find((i) => i.key === '2033-10')!;
  assert.equal(inv.total, 15990);
  assert.equal(F.summarize(d, '2033-08-01', '2033-09-30').expense - F.summarize(d, '2033-08-01', '2033-09-30').debit, 15990 + 0);
  assert.deepEqual(ledger.importInvoice({ card_id: c5, invoice_key: '2033-10', items }), { imported: 0, duplicates: 3, refunds: 0, unmatched: ['LOJA SEM COMPRA'] });
});

test('fatura PDF: centavos da 1ª parcela e mês sem fatura são corrigidos pelas faturas seguintes', () => {
  const c6 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C6', 900000, 23, 1, acc1).lastInsertRowid);
  type Item = { date: string; description: string; amount: number; installment: { number: number; total: number } | null };
  const loja = (number: number, amount: number): Item => ({ date: '2034-12-12', description: 'CENTAURO', amount, installment: { number, total: 2 } });
  const toro = (number: number): Item => ({ date: '2034-05-16', description: 'TORO', amount: 1990, installment: { number, total: 12 } });
  const parts = (desc: string) => db.all<{ amount: number; invoice_key: string }>(
    `SELECT i.amount, i.invoice_key FROM credit_card_installments i JOIN transactions t ON t.id = i.transaction_id WHERE t.card_id = ? AND t.description = ? ORDER BY i.number`, c6, desc)
    .map((p) => ({ ...p }));
  ledger.importInvoice({ card_id: c6, invoice_key: '2035-01', items: [loja(1, 20000), toro(8)] });
  ledger.importInvoice({ card_id: c6, invoice_key: '2035-02', items: [loja(2, 19999), toro(9)] });
  ledger.importInvoice({ card_id: c6, invoice_key: '2035-03', items: [toro(10)] });
  ledger.importInvoice({ card_id: c6, invoice_key: '2035-05', items: [toro(11)] });
  assert.deepEqual(parts('CENTAURO'), [{ amount: 20000, invoice_key: '2035-01' }, { amount: 19999, invoice_key: '2035-02' }]);
  assert.equal(db.get<{ amount: number }>("SELECT amount FROM transactions WHERE card_id = ? AND description = 'CENTAURO'", c6)!.amount, 39999);
  assert.deepEqual(parts('TORO').slice(7).map((p) => p.invoice_key), ['2035-01', '2035-02', '2035-03', '2035-05', '2035-06']);
});

test('estorno de compra parcelada cancela parcelas futuras e credita as já faturadas', () => {
  const c2 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C2', 300000, 23, 1, acc1).lastInsertRowid);
  const buy = ledger.saveTransaction({ type: 'expense', description: 'Fone 6x', amount: 60000, date: '2029-09-10', card_id: c2, installments: 6 });
  ledger.saveTransaction({ type: 'expense', description: 'Mercado', amount: 5000, date: '2029-11-20', card_id: c2 });
  ledger.saveTransaction({ type: 'invoice_payment', description: 'Pag', amount: 10000, date: '2029-10-01', card_id: c2, account_id: acc1, invoice_key: '2029-10' });
  ledger.saveTransaction({ type: 'invoice_payment', description: 'Pag', amount: 10000, date: '2029-11-01', card_id: c2, account_id: acc1, invoice_key: '2029-11' });
  const view = (today: string) => {
    const d = ledger.loadData();
    return Object.fromEntries(F.cardInvoices(d.cards.find((c) => c.id === c2)!, d, today).map((i) => [i.key, [i.total, i.remaining]]));
  };

  const partial = ledger.saveTransaction({ type: 'refund', description: 'Estorno parcial', amount: 15000, date: '2029-11-28', refund_of: buy });
  let v = view('2029-12-01');
  assert.deepEqual(v['2030-03'], [0, 0]);
  assert.deepEqual(v['2030-02'], [5000, 5000]);

  ledger.saveTransaction({ type: 'refund', description: 'Estorno resto', amount: 45000, date: '2029-11-28', refund_of: buy });
  v = view('2029-12-01');
  assert.deepEqual(v['2029-12'], [15000, 15000]);
  assert.deepEqual(v['2030-01'], [-30000, 0]);
  assert.deepEqual(v['2030-02'], [0, 0]);
  assert.deepEqual(v['2030-03'], [0, 0]);

  ledger.deleteTransaction(partial);
  v = view('2029-12-01');
  assert.deepEqual(v['2030-03'], [0, 0]);
  assert.deepEqual(v['2030-02'], [0, 0]);
  assert.deepEqual(v['2030-01'], [-15000, 0]);
  assert.deepEqual(v['2029-12'], [15000, 15000]);
});

test('saldo a favor (crédito ou pagamento a maior) passa para a fatura seguinte', () => {
  const c3 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C3', 300000, 23, 1, acc1).lastInsertRowid);
  ledger.saveTransaction({ type: 'expense', description: 'A', amount: 10000, date: '2031-01-10', card_id: c3 });
  ledger.saveTransaction({ type: 'expense', description: 'B', amount: 8000, date: '2031-02-10', card_id: c3 });
  ledger.saveTransaction({ type: 'invoice_payment', description: 'Pag a maior', amount: 15000, date: '2031-02-01', card_id: c3, account_id: acc1, invoice_key: '2031-02' });
  const d = ledger.loadData();
  const inv = Object.fromEntries(F.cardInvoices(d.cards.find((c) => c.id === c3)!, d, '2031-02-15').map((i) => [i.key, i]));
  assert.equal(inv['2031-02'].remaining, 0);
  assert.equal(inv['2031-03'].carried, -5000);
  assert.equal(inv['2031-03'].remaining, 3000);
});

test('pagamentos do extrato vão para a fatura certa (antecipação, troca de vencimento) e faturas antes do 1º PDF são quitadas', () => {
  const c7 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C7', 900000, 23, 1, acc1).lastInsertRowid);
  const buy = (date: string, amount: number, number = 1, total = 1) => ({ date, description: `X${date}${number}`, amount, installment: total > 1 ? { number, total } : null });
  ledger.importInvoice({ card_id: c7, invoice_key: '2036-02', closing_date: '2036-02-14', due_date: '2036-02-20', items: [buy('2036-02-01', 132995 - 5000), buy('2035-12-10', 5000, 3, 4)] });
  ledger.importInvoice({ card_id: c7, invoice_key: '2036-03', closing_date: '2036-03-14', due_date: '2036-03-20', items: [buy('2036-03-01', 103262 - 5000)] });
  ledger.importInvoice({ card_id: c7, invoice_key: '2036-05', closing_date: '2036-04-23', due_date: '2036-05-01', items: [buy('2036-04-01', 150041)] });
  const pay = (date: string, amount: number) => ({ date, description: 'Pagamento efetuado — Pagamento Fatura', amount: -amount, pay_card_id: c7 });
  ledger.importTransactions({ account_id: acc1, card_id: null, rows: [
    pay('2036-05-04', 98217), pay('2036-04-17', 51824), pay('2036-03-20', 84367),
    pay('2036-02-20', 18895), pay('2036-02-16', 29550), pay('2036-02-12', 103445),
  ] });
  const d = ledger.loadData();
  const keyOf = (amount: number) => d.transactions.find((t) => t.card_id === c7 && t.type === 'invoice_payment' && t.amount === amount)!.invoice_key;
  assert.deepEqual([103445, 29550, 18895, 84367, 51824, 98217].map(keyOf), ['2036-02', '2036-02', '2036-03', '2036-03', '2036-05', '2036-05']);
  const inv = Object.fromEntries(F.cardInvoices(d.cards.find((c) => c.id === c7)!, d, '2036-05-10').map((i) => [i.key, i]));
  for (const k of ['2036-02', '2036-03', '2036-05']) assert.equal(inv[k].remaining, 0, k);
  assert.equal(inv['2035-12'].status, 'paid');
  assert.equal(inv['2036-01'].status, 'paid');
  assert.equal(d.transactions.filter((t) => t.card_id === c7 && t.description === 'Quitação anterior ao controle' && t.account_id === null).length, 2);
});

test('marcar fatura como paga: não mexe em conta, libera limite e o pagamento do extrato vai para ela depois', () => {
  const c8 = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'C8', 500000, 23, 1, acc1).lastInsertRowid);
  ledger.importInvoice({ card_id: c8, invoice_key: '2025-03', closing_date: '2025-02-23', due_date: '2025-03-01',
    items: [{ date: '2025-02-10', description: 'MERCADO', amount: 20000, installment: null }] });
  const balanceBefore = F.accountBalances(ledger.loadData(), '2025-12-31').get(acc1);
  const view = () => { const d = ledger.loadData(); const c = d.cards.find((x) => x.id === c8)!; const invs = F.cardInvoices(c, d, '2025-03-05'); return { inv: invs.find((i) => i.key === '2025-03')!, usage: F.cardUsage(c, d, invs), d }; };
  assert.throws(() => ledger.markInvoicePaid(c8, '2099-01', true), /não encontrada|fechada/);

  ledger.markInvoicePaid(c8, '2025-03', true);
  let v = view();
  assert.equal(v.inv.status === 'paid' || F.todayISO() < v.inv.closing, true);
  assert.equal(F.accountBalances(v.d, '2025-12-31').get(acc1), balanceBefore);
  const d = v.d; const c = d.cards.find((x) => x.id === c8)!;
  const atMarch = F.cardInvoices(c, d, '2025-03-05').find((i) => i.key === '2025-03')!;
  assert.equal(atMarch.remaining, 0);
  assert.equal(atMarch.unpaidRecorded, 20000);
  assert.equal(v.usage.used, 0);

  ledger.importTransactions({ account_id: acc1, card_id: null, rows: [{ date: '2025-03-01', description: 'Pagamento Fatura', amount: -20000, pay_card_id: c8 }] });
  v = view();
  assert.equal(v.d.transactions.find((t) => t.card_id === c8 && t.type === 'invoice_payment')!.invoice_key, '2025-03');
  assert.equal(v.inv.unpaidRecorded, 0);
  assert.equal(v.usage.used, 0);

  ledger.markInvoicePaid(c8, '2025-03', false);
  assert.equal(view().inv.markedPaid, false);
});

test('investimentos: aporte sai da conta sem virar despesa, retirada volta sem virar receita, rendimento é receita', async () => {
  const inv = await import('./investments.ts');
  const express = (await import('express')).default;
  const app = express(); app.use(express.json()); app.use('/inv', inv.investmentsRouter);
  app.use((err: Error, _q: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }, _n: unknown) => res.status(400).json({ error: err.message }));
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${port}/inv${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
  };
  try {
    const cdb = db.get<{ id: number }>("SELECT id FROM investment_classes WHERE key = 'cdb'")!.id;
    const acao = db.get<{ id: number }>("SELECT id FROM investment_classes WHERE key = 'acao'")!.id;
    const range = ['2040-01-01', '2040-12-31'] as const;
    const before = F.summarize(ledger.loadData(), ...range);
    const bal0 = F.accountBalances(ledger.loadData(), '2040-12-31').get(acc1)!;

    const { id: cdbId } = await call('POST', '/assets', { name: 'CDB Banco X', class_id: cdb, institution_name: 'Inter', start_date: '2040-01-10',
      initial: { quantity: null, unit_price: null, amount: 100000, fees: 0, account_id: acc1 }, current: { unit_price: null, value: 100500 } });
    await call('POST', '/movements', { investment_id: cdbId, type: 'withdrawal', date: '2040-06-10', amount: 30000, account_id: acc1 });
    const { id: petr } = await call('POST', '/assets', { name: 'Petrobras', ticker: 'petr4', class_id: acao, institution_name: 'XP', start_date: '2040-02-01',
      initial: { quantity: 10, unit_price: 3000, amount: 30000, fees: 100, account_id: acc1 } });
    await call('POST', '/income', { investment_id: petr, type: 'dividend', date: '2040-03-15', gross: 1500, tax: 0, status: 'received', account_id: acc1 });
    await call('POST', '/income', { investment_id: petr, type: 'jcp', date: '2040-12-15', gross: 900, tax: 135, status: 'expected', account_id: acc1 });
    await assert.rejects(call('POST', '/movements', { investment_id: petr, type: 'sell', date: '2040-03-01', quantity: 11, unit_price: 3500, account_id: acc1 }), /maior que a posição/);

    const d = ledger.loadData();
    const s = F.summarize(d, ...range);
    assert.equal(s.expense, before.expense);
    assert.equal(s.income - before.income, 1500);
    const bal = F.accountBalances(d, '2040-12-31').get(acc1)!;
    assert.equal(bal - bal0, -100000 + 30000 - 30100 + 1500);
    assert.equal(db.get<{ t: string }>("SELECT ticker t FROM investments WHERE id = ?", petr)!.t, 'PETR4');

    const linked = d.transactions.find((t) => t.description === 'Aporte — CDB Banco X')!;
    assert.throws(() => ledger.deleteTransaction(linked.id), /aba Investimentos/);
    await call('DELETE', `/assets/${cdbId}`);
    await call('DELETE', `/assets/${petr}`);
    assert.equal(F.accountBalances(ledger.loadData(), '2040-12-31').get(acc1), bal0);
  } finally { server.close(); }
});

test('backup e restauração preservam tudo', () => {
  const before = ledger.loadData();
  const b = JSON.parse(JSON.stringify(backup.exportBackup()));
  ledger.saveTransaction({ type: 'income', description: 'Depois do backup', amount: 999, date: '2027-03-01', account_id: acc1 });
  backup.restoreBackup(b);
  const after = ledger.loadData();
  assert.equal(after.transactions.length, before.transactions.length);
  assert.equal(after.installments.length, before.installments.length);
  assert.deepEqual(F.accountBalances(after, '2099-01-01'), F.accountBalances(before, '2099-01-01'));
  assert.throws(() => backup.restoreBackup({ app: 'outro' }), /inválido/);
  assert.equal(ledger.loadData().transactions.length, before.transactions.length);
});
