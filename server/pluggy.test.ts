import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

process.env.FINANCE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-pluggy-'));
const db = await import('./db.ts');
const ledger = await import('./ledger.ts');
const seed = await import('./seed.ts');
const pluggy = await import('./pluggy.ts');

const ITEM = '11111111-2222-3333-4444-555555555555';
let itemStatus = 'UPDATED';
let listAllowed = false;
const bankTx: Record<string, unknown>[] = [];
const cardTx: Record<string, unknown>[] = [];
const calls: string[] = [];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
pluggy.setPluggyFetch((async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  calls.push(url.pathname);
  if (url.pathname === '/auth') {
    const b = JSON.parse(String(init?.body));
    return b.clientSecret === 'segredo-certo' ? json({ apiKey: 'k' }) : json({ message: 'invalid' }, 401);
  }
  if (url.pathname === '/v2/items') return listAllowed ? json({ results: [{ id: ITEM, status: 'UPDATED' }], next: null }) : json({ message: 'Forbidden' }, 403);
  if (url.pathname === `/items/${ITEM}`) return json({ id: ITEM, status: itemStatus, connector: { id: 1, name: 'Inter' }, consentExpiresAt: '2027-11-01T00:00:00.000Z',
    error: itemStatus === 'LOGIN_ERROR' ? { code: 'USER_AUTHORIZATION_EXPIRED' } : null });
  if (url.pathname === '/accounts') return json({ results: [
    { id: 'acc-bank', itemId: ITEM, type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Conta Corrente', balance: 1234.56, currencyCode: 'BRL' },
    { id: 'acc-card', itemId: ITEM, type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Cartão Inter', balance: 500, currencyCode: 'BRL', creditData: { creditLimit: 3000 } },
    { id: 'acc-new', itemId: ITEM, type: 'BANK', subtype: 'SAVINGS_ACCOUNT', name: 'Poupança', balance: 300, currencyCode: 'BRL' },
  ] });
  if (url.pathname === '/bills') return json({ results: [{ id: 'bill-11', dueDate: '2026-11-10T00:00:00.000Z', totalAmount: 200 }, { id: 'bill-12', dueDate: '2026-12-10T00:00:00.000Z', totalAmount: 100 }] });
  if (url.pathname === '/v2/transactions') {
    const acc = url.searchParams.get('accountId');
    const list = acc === 'acc-bank' ? bankTx : acc === 'acc-card' ? cardTx : acc === 'acc-new' ? [{ id: 'n1', providerId: 'pn1', date: '2026-11-20T00:00:00.000Z', description: 'Depósito', amount: 50, currencyCode: 'BRL', type: 'CREDIT', status: 'POSTED' }] : [];
    const after = Number(url.searchParams.get('after') ?? 0);
    const page = list.slice(after, after + 2);
    return json({ results: page, next: after + 2 < list.length ? `?accountId=${acc}&after=${after + 2}` : null });
  }
  return json({ message: 'not found' }, 404);
}) as typeof fetch);

let base = '';
let acc = 0, card = 0, invest = 0;
const call = async (method: string, p: string, body?: unknown) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? 'erro');
  return j;
};
const n = (sql: string, ...p: (string | number)[]) => db.get<{ n: number }>(sql, ...p)!.n;

before(async () => {
  db.migrate(); seed.initialize(); seed.clearDemo();
  acc = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('Principal','checking',100000)").lastInsertRowid);
  invest = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('Investimentos','investment',0)").lastInsertRowid);
  card = Number(db.run('INSERT INTO credit_cards (name, credit_limit, closing_day, due_day, pay_account_id) VALUES (?,?,?,?,?)', 'Inter', 300000, 3, 10, acc).lastInsertRowid);
  ledger.importTransactions({ account_id: acc, card_id: null, rows: [{ date: '2026-11-05', description: 'PIX RECEBIDO FULANO', amount: 10000 }] });
  ledger.importInvoice({ card_id: card, invoice_key: '2026-11', items: [{ date: '2026-10-14', description: 'IFD*ANDERSON SILVA', amount: 2373, installment: null }] });
  const app = express();
  app.use(express.json());
  app.use('/api/pluggy', pluggy.pluggyRouter);
  app.use((e: Error, _q: express.Request, res: express.Response, _n: express.NextFunction) => { void _n; res.status(400).json({ error: e.message }); });
  await new Promise<void>((ok) => { const s = app.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${(s.address() as { port: number }).port}/api`; s.unref(); ok(); }); });
  bankTx.push(
    { id: 'b1', providerId: 'p-b1', date: '2026-11-05T00:00:00.000Z', description: 'Pix recebido: Fulano', amount: 100, currencyCode: 'BRL', type: 'CREDIT', status: 'POSTED' },
    { id: 'b2', providerId: 'p-b2', date: '2026-11-06T13:00:00.000Z', description: 'Supermercado', amount: -45.9, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED' },
    { id: 'b3', providerId: 'p-b3', date: '2026-11-10T00:00:00.000Z', description: 'Pagamento de fatura cartão Inter', amount: -200, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED' },
    { id: 'b4', providerId: 'p-b4', date: '2026-11-12T00:00:00.000Z', description: 'Aplicação CDB', amount: -300, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED' },
    { id: 'b5', providerId: 'p-b5', date: '2026-11-30T00:00:00.000Z', description: 'Agendado', amount: -10, currencyCode: 'BRL', type: 'DEBIT', status: 'PENDING' },
  );
  cardTx.push(
    { id: 'c1', providerId: 'p-c1', date: '2026-10-20T00:00:00.000Z', description: 'Loja X', amount: 100, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', creditCardMetadata: { installmentNumber: 2, totalInstallments: 3, purchaseDate: '2026-09-20T00:00:00.000Z', billId: 'bill-11' } },
    { id: 'c2', providerId: 'p-c2', date: '2026-10-25T00:00:00.000Z', description: 'Restaurante', amount: 80, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', creditCardMetadata: { billId: 'bill-11' } },
    { id: 'c3', providerId: 'p-c3', date: '2026-10-28T00:00:00.000Z', description: 'Restaurante', amount: -80, currencyCode: 'BRL', type: 'CREDIT', status: 'POSTED', operationType: 'ESTORNO', creditCardMetadata: { billId: 'bill-11' } },
    { id: 'c4', providerId: 'p-c4', date: '2026-11-10T00:00:00.000Z', description: 'Pagamento recebido', amount: -200, currencyCode: 'BRL', type: 'CREDIT', status: 'POSTED', operationType: 'PAGAMENTO_FATURA' },
    { id: 'c6', date: '2026-10-15T12:00:00.000Z', description: 'IFD ANDERSON SILVA     RIO DE JANEIR BRA', amount: 23.73, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-11' } },
    { id: 'c7', date: '2026-10-26T12:00:00.000Z', description: 'MERCADO X', amount: 50, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-11' } },
    { id: 'c8', date: '2026-10-27T12:00:00.000Z', description: 'MERCADO X', amount: -50, currencyCode: 'BRL', type: 'CREDIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-11' } },
    { id: 'c9', date: '2026-09-20T03:00:00.000Z', description: 'Loja X', amount: 100, currencyCode: 'BRL', type: 'DEBIT', status: 'PENDING', operationType: 'PAGAMENTO', creditCardMetadata: { installmentNumber: 3, totalInstallments: 3, purchaseDate: '2026-09-20T00:00:00.000Z' } },
  );
});

test('credenciais: confere antes de salvar e o segredo não vai para a tela', async () => {
  await assert.rejects(call('PUT', '/pluggy/credentials', { client_id: 'cliente-123', client_secret: 'errado' }), /inválidos/);
  const s = await call('PUT', '/pluggy/credentials', { client_id: 'cliente-123', client_secret: 'segredo-certo' });
  assert.equal(s.configured, true);
  assert.equal(s.discovered, null);
  assert.equal(s.items.length, 0);
  assert.ok(!('pluggy_client_secret' in ledger.loadData().settings));
  assert.equal(JSON.stringify(s).includes('segredo-certo'), false);
});

test('item: valida o ID e traz as contas', async () => {
  await assert.rejects(call('POST', '/pluggy/items', { item_id: 'abc' }), /ID do item/);
  const s = await call('POST', '/pluggy/items', { item_id: ITEM });
  assert.equal(s.items[0].institution, 'Inter');
  assert.equal(s.accounts.length, 3);
  assert.equal(s.accounts.find((a: { id: string }) => a.id === 'acc-bank').balance, 123456);
});

test('sincronização da conta: sem duplicar o CSV, pagamento de fatura, aplicação e pendentes', async () => {
  await call('PUT', '/pluggy/accounts/acc-bank', { target: acc, start_date: '2026-11-01' });
  await call('PUT', '/pluggy/accounts/acc-card', { target: card, start_date: '2026-09-01' });
  const st = await call('GET', '/pluggy');
  assert.equal(st.accounts.find((a: { id: string }) => a.id === 'acc-bank').pay_card_id, card);
  const before = n('SELECT COUNT(*) n FROM transactions WHERE account_id = ?', acc);
  const r = await call('POST', '/pluggy/sync');
  const bank = r.accounts.find((a: { name: string }) => a.name === 'Conta Corrente');
  assert.equal(bank.imported, 2);
  assert.equal(bank.duplicates, 1);
  assert.equal(bank.ignored['aplicações/resgates sem conta de investimento definida'], 1);
  assert.equal(bank.ignored['pendentes ou agendadas (entram quando liquidadas)'], 1);
  assert.equal(n('SELECT COUNT(*) n FROM transactions WHERE account_id = ?', acc) - before, 2);
  const pay = db.get<{ card_id: number; invoice_key: string }>("SELECT * FROM transactions WHERE type = 'invoice_payment'")!;
  assert.equal(pay.card_id, card);
  const sup = db.get<{ type: string; amount: number; date: string }>("SELECT * FROM transactions WHERE description = 'Supermercado'")!;
  assert.deepEqual([sup.type, sup.amount, sup.date], ['expense', 4590, '2026-11-06']);
  assert.ok(calls.filter((c) => c === '/v2/transactions').length >= 3);
});

test('cartão: parcelas viram uma compra, estorno ligado, pagamento ignorado', () => {
  const loja = db.get<{ id: number; amount: number; installments: number; date: string }>("SELECT * FROM transactions WHERE description = 'Loja X'")!;
  assert.deepEqual([loja.installments, loja.amount, loja.date], [3, 30000, '2026-09-20']);
  assert.equal(db.get<{ invoice_key: string }>('SELECT invoice_key FROM credit_card_installments WHERE transaction_id = ? AND number = 2', loja.id)!.invoice_key, '2026-11');
  const rest = db.get<{ id: number }>("SELECT id FROM transactions WHERE description = 'Restaurante' AND type = 'expense'")!;
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE type = 'refund' AND refund_of = ?", rest.id), 1);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE card_id = ? AND type = 'invoice_payment' AND account_id IS NOT NULL", card), 1);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE card_id = ? AND type = 'invoice_payment' AND account_id IS NULL AND invoice_key = '2026-10'", card), 1);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description LIKE 'IFD%ANDERSON%'"), 1);
  const merc = db.get<{ id: number }>("SELECT id FROM transactions WHERE description = 'MERCADO X' AND type = 'expense'")!;
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE type = 'refund' AND refund_of = ?", merc.id), 1);
  assert.equal(db.get<{ installments: number }>("SELECT installments FROM transactions WHERE description = 'Loja X'")!.installments, 3);
});

test('sincronizar de novo não duplica; apagado pelo usuário não volta; nova parcela casa com a compra', async () => {
  const total = n('SELECT COUNT(*) n FROM transactions');
  await call('POST', '/pluggy/sync');
  assert.equal(n('SELECT COUNT(*) n FROM transactions'), total);
  const sup = db.get<{ id: number }>("SELECT id FROM transactions WHERE description = 'Supermercado'")!.id;
  ledger.deleteTransaction(sup);
  cardTx.push({ id: 'c5', providerId: 'p-c5', date: '2026-11-20T00:00:00.000Z', description: 'Loja X', amount: 100, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', creditCardMetadata: { installmentNumber: 3, totalInstallments: 3, purchaseDate: '2026-09-20T00:00:00.000Z', billId: 'bill-12' } });
  const r = await call('POST', '/pluggy/sync');
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description = 'Supermercado'"), 0);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description = 'Loja X'"), 1);
  assert.equal(r.accounts.find((a: { name: string }) => a.name === 'Cartão Inter').duplicates, 1);
});

test('faturas já vindas do PDF não são reimportadas; metrô devolvido não entra; parcelas do PDF não duplicam', async () => {
  db.run("INSERT INTO credit_card_invoices (card_id, invoice_key, closing_date, due_date) VALUES (?, '2026-11', '2026-10-31', '2026-11-10') ON CONFLICT(card_id, invoice_key) DO UPDATE SET closing_date = excluded.closing_date", card);
  ledger.importInvoice({ card_id: card, invoice_key: '2026-11', items: [{ date: '2026-10-05', description: 'Sofa*Loja', amount: 10001, installment: { number: 1, total: 3 } }] });
  cardTx.push(
    { id: 'd1', providerId: 'p-d1', date: '2026-10-29T12:00:00.000Z', description: 'NOVA LOJA', amount: 30, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-11' } },
    { id: 'd2', providerId: 'p-d2', date: '2026-11-15T15:00:00.000Z', description: 'METRO RJ', amount: 7.9, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-12' } },
    { id: 'd3', providerId: 'p-d3', date: '2026-11-16T03:00:00.000Z', description: 'PAGAMENTO TRANSPORTE', amount: -7.9, currencyCode: 'BRL', type: 'CREDIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-12' } },
    { id: 'd4', providerId: 'p-d4', date: '2026-11-18T12:00:00.000Z', description: 'PADARIA', amount: 12, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { billId: 'bill-12' } },
    { id: 'd5', providerId: 'p-d5', date: '2026-11-05T03:00:00.000Z', description: 'SOFA LOJA RIO BRA', amount: 100, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { installmentNumber: 2, totalInstallments: 3, purchaseDate: '2026-10-05T00:00:00.000Z', billId: 'bill-12' } },
    { id: 'd6', providerId: 'p-d6', date: '2026-11-25T03:00:00.000Z', description: 'SOFA LOJA RIO BRA', amount: 100, currencyCode: 'BRL', type: 'DEBIT', status: 'POSTED', operationType: 'PAGAMENTO', creditCardMetadata: { installmentNumber: 3, totalInstallments: 3, purchaseDate: '2026-10-05T00:00:00.000Z' } },
  );
  const r = await call('POST', '/pluggy/sync');
  const cr = r.accounts.find((a: { name: string }) => a.name === 'Cartão Inter');
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description = 'NOVA LOJA'"), 0);
  assert.equal(cr.ignored['faturas já importadas dos PDFs'], 1);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description LIKE 'METRO%'"), 0);
  assert.equal(cr.ignored['tarifas de transporte devolvidas pelo banco (não entram na fatura)'], 2);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description = 'PADARIA'"), 1);
  assert.equal(n("SELECT COUNT(*) n FROM transactions WHERE description LIKE 'SOFA%' OR description LIKE 'Sofa%'"), 1);
});

test('aplicação vira transferência quando há conta de investimento', async () => {
  db.run('DELETE FROM pluggy_seen');
  await call('PUT', '/pluggy/accounts/acc-bank', { target: acc, start_date: '2026-11-01', invest_account_id: invest });
  await call('POST', '/pluggy/sync');
  const t = db.get<{ type: string; account_id: number; to_account_id: number; amount: number }>("SELECT * FROM transactions WHERE description = 'Aplicação CDB'")!;
  assert.deepEqual([t.type, t.account_id, t.to_account_id, t.amount], ['transfer', acc, invest, 30000]);
});

test('conta nova criada pelo app fica com o saldo do banco', async () => {
  const s = await call('PUT', '/pluggy/accounts/acc-new', { target: 'new' });
  const local = s.accounts.find((a: { id: string }) => a.id === 'acc-new').local_account_id;
  await call('POST', '/pluggy/sync');
  const data = ledger.loadData();
  const { accountBalances, todayISO } = await import('../shared/finance.ts');
  assert.equal(accountBalances(data, todayISO()).get(local), 30000);
  assert.equal(data.accounts.find((a) => a.id === local)!.type, 'savings');
});

test('conta vinculada antes do cartão (ex.: após resetar): pagamentos encontram o cartão e as faturas ganham o vencimento real', async () => {
  db.run('UPDATE credit_cards SET pay_account_id = NULL, due_day = 25 WHERE id = ?', card);
  db.run("UPDATE pluggy_accounts SET pay_card_id = NULL WHERE id = 'acc-bank'");
  db.run("DELETE FROM transactions WHERE type = 'invoice_payment' AND account_id IS NOT NULL");
  db.run("DELETE FROM pluggy_seen WHERE account_id = 'acc-bank'");
  await call('POST', '/pluggy/sync');
  assert.equal(db.get<{ pay_card_id: number }>("SELECT pay_card_id FROM pluggy_accounts WHERE id = 'acc-bank'")!.pay_card_id, card);
  const pay = db.get<{ card_id: number; invoice_key: string }>("SELECT card_id, invoice_key FROM transactions WHERE type = 'invoice_payment' AND account_id IS NOT NULL")!;
  assert.deepEqual([pay.card_id, pay.invoice_key], [card, '2026-11']);
  assert.equal(db.get<{ due_date: string }>("SELECT due_date FROM credit_card_invoices WHERE card_id = ? AND invoice_key = '2026-12'", card)!.due_date, '2026-12-10');
  assert.equal(db.get<{ due_day: number }>('SELECT due_day FROM credit_cards WHERE id = ?', card)!.due_day, 10);
});

test('pagamento da conta vai para a fatura certa pelo valor e vencimento do banco', () => {
  const bills = [
    { key: '2026-02', due: '2026-02-20', total: 211291 }, { key: '2026-03', due: '2026-03-20', total: 84367 },
    { key: '2026-05', due: '2026-05-01', total: 150041 }, { key: '2026-10', due: '2026-10-01', total: 115932 },
    { key: '2026-11', due: '2026-11-01', total: 159945 }, { key: '2026-12', due: '2026-12-01', total: 148909 },
  ];
  assert.equal(pluggy.billForPayment(bills, '2026-11-01', 159945), '2026-11');
  assert.equal(pluggy.billForPayment(bills, '2026-12-01', 148909), '2026-12');
  assert.equal(pluggy.billForPayment(bills, '2026-01-23', 107846), '2026-02');
  assert.equal(pluggy.billForPayment(bills, '2026-03-20', 84367), '2026-03');
  assert.equal(pluggy.billForPayment(bills, '2026-04-17', 51824), '2026-05');
  assert.equal(pluggy.billForPayment(undefined, '2026-04-17', 1), undefined);
});

test('descoberta automática quando a Pluggy permite listar, sem duplicar o item', async () => {
  listAllowed = true;
  const r = await call('POST', '/pluggy/discover');
  assert.equal(r.discovered, 0);
  db.run("DELETE FROM bank_connections WHERE provider = 'meupluggy'");
  const r2 = await call('POST', '/pluggy/discover');
  assert.equal(r2.discovered, 1);
  assert.equal(r2.items.length, 1);
  assert.ok(r2.accounts.some((a: { local_account_id: number | null }) => a.local_account_id === acc));
  listAllowed = false;
});

test('autorização expirada: não lê transações e mostra o motivo', async () => {
  itemStatus = 'LOGIN_ERROR';
  const before = calls.length;
  const r = await call('POST', '/pluggy/sync');
  assert.equal(r.items[0].status, 'expired');
  assert.match(r.items[0].error, /expirou/);
  assert.equal(calls.slice(before).filter((c) => c === '/v2/transactions').length, 0);
});
