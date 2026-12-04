import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FINANCE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-cat-'));
const db = await import('./db.ts');
const ledger = await import('./ledger.ts');
const seed = await import('./seed.ts');
const cz = await import('./categorize.ts');

let acc = 0;
const catId = (name: string, kind = 'expense') => db.get<{ id: number }>('SELECT id FROM categories WHERE name = ? AND kind = ?', name, kind)!.id;
const tx = (desc: string) => db.get<{ id: number; category_id: number; category_source: string | null }>('SELECT id, category_id, category_source FROM transactions WHERE description = ?', desc)!;

before(() => {
  db.migrate(); seed.initialize(); seed.clearDemo();
  acc = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('A','checking',0)").lastInsertRowid);
});

test('importação já sai categorizada (automática); Pix para pessoa recebe só a forma (Pix enviado)', () => {
  ledger.importTransactions({ account_id: acc, card_id: null, rows: [
    { date: '2026-11-01', description: 'Compra no débito — Prezunic 731  Rio De Janeir Bra', amount: -5000 },
    { date: '2026-11-02', description: 'Pix enviado — Maria Souza', amount: -2000 },
    { date: '2026-11-03', description: 'Pix enviado — Maria Souza', amount: -3000 },
  ] });
  const p = tx('Compra no débito — Prezunic 731  Rio De Janeir Bra');
  assert.equal(p.category_id, catId('Mercado'));
  assert.equal(p.category_source, 'auto');
  const pix = db.get<{ category_id: number; category_source: string }>("SELECT category_id, category_source FROM transactions WHERE description = 'Pix enviado — Maria Souza'")!;
  assert.equal(pix.category_id, catId('Pix enviado'));
  assert.equal(pix.category_source, 'auto');
});

test('revisão agrupa por estabelecimento; aplicar vira escolha do usuário e cria regra', () => {
  const groups = cz.reviewGroups();
  const maria = groups.find((g) => g.sample.includes('Maria'))!;
  assert.equal(maria.count, 2);
  assert.equal(maria.suggestion?.source, 'forma de pagamento');
  const prez = groups.find((g) => g.sample.includes('Prezunic'))!;
  assert.equal(prez.auto, true);
  const r = cz.applyCategories({ items: [{ ids: maria.ids, category_id: catId('Moradia'), rule: 'maria souza' }, { ids: prez.ids, category_id: catId('Mercado') }] });
  assert.equal(r.updated, 3); assert.equal(r.rules, 1);
  assert.equal(tx('Compra no débito — Prezunic 731  Rio De Janeir Bra').category_source, null);
  assert.equal(cz.reviewGroups().length, 0);
});

test('regra e histórico valem nas próximas importações', () => {
  ledger.importTransactions({ account_id: acc, card_id: null, rows: [
    { date: '2026-11-10', description: 'Pix enviado — Maria Souza Aluguel', amount: -150000 },
    { date: '2026-11-11', description: 'PREZUNIC 731           RIO DE JANEIR BRA', amount: -800 },
  ] });
  assert.equal(tx('Pix enviado — Maria Souza Aluguel').category_id, catId('Moradia'));
  assert.equal(tx('PREZUNIC 731           RIO DE JANEIR BRA').category_id, catId('Mercado'));
});

test('categoria escolhida à mão nunca é trocada; editar marca como sua', () => {
  const id = ledger.saveTransaction({ type: 'expense', description: 'Prezunic jantar', amount: 9000, date: '2026-11-12', account_id: acc, category_id: catId('Alimentação') });
  assert.equal(tx('Prezunic jantar').category_source, null);
  assert.equal(cz.reviewGroups().some((g) => g.ids.includes(id)), false);
  assert.equal(cz.applyCategories({ items: [{ ids: [id], category_id: catId('Mercado') }] }).updated, 0);
  assert.equal(tx('Prezunic jantar').category_id, catId('Alimentação'));
  ledger.importTransactions({ account_id: acc, card_id: null, rows: [{ date: '2026-11-13', description: 'Posto Esso  Rio', amount: -10000 }] });
  const p = tx('Posto Esso  Rio');
  assert.equal(p.category_source, 'auto');
  ledger.saveTransaction({ type: 'expense', description: 'Posto Esso  Rio', amount: 10000, date: '2026-11-13', account_id: acc, category_id: catId('Transporte') }, p.id);
  assert.equal(tx('Posto Esso  Rio').category_source, null);
});

test('nome de exibição: só desta, mesmo nome real ou mesmo nome exibido; a descrição original não muda', () => {
  const name = (id: number) => db.get<{ description: string; display_name: string | null }>('SELECT description, display_name FROM transactions WHERE id = ?', id)!;
  const mk = (description: string, date: string) => ledger.saveTransaction({ type: 'expense', description, amount: 100, date, account_id: acc });
  const a = mk('Pix enviado — Joao Silva', '2026-11-20'), b = mk('Pix enviado — Joao Silva', '2026-11-21'), c = mk('PIX JOAO SILVA', '2026-11-22');
  const edit = (id: number, display_name: string, apply_to: string | null) =>
    ledger.saveTransaction({ type: 'expense', description: name(id).description, amount: 100, date: '2026-11-20', account_id: acc, display_name, apply_to }, id);
  edit(a, 'João', null);
  assert.equal(name(a).display_name, 'João'); assert.equal(name(b).display_name, null);
  const d = mk('PIX ENVIADO - Joao  Silva', '2026-11-23');
  edit(a, 'João Silva', 'description');
  assert.equal(name(b).display_name, 'João Silva'); assert.equal(name(d).display_name, 'João Silva'); assert.equal(name(c).display_name, null);
  edit(c, 'João Silva', null);
  edit(c, 'Pix enviado - João Silva', 'display_name');
  for (const id of [a, b, c, d]) assert.equal(name(id).display_name, 'Pix enviado - João Silva');
  assert.equal(name(a).description, 'Pix enviado — Joao Silva');
  edit(a, '  ', 'description');
  assert.equal(name(a).display_name, null); assert.equal(name(b).display_name, null);
  edit(c, 'Joãozinho', null);
  ledger.saveTransaction({ type: 'expense', description: 'PIX JOAO SILVA', amount: 200, date: '2026-11-22', account_id: acc }, c);
  assert.equal(name(c).display_name, 'Joãozinho');
  const inc = ledger.saveTransaction({ type: 'income', description: 'Pix enviado — Joao Silva', amount: 100, date: '2026-11-24', account_id: acc });
  ledger.saveTransaction({ type: 'expense', description: name(a).description, amount: 100, date: '2026-11-20', account_id: acc, display_name: 'João', category_id: catId('Mercado'), apply_to: 'description' }, a);
  const cat = (id: number) => db.get<{ category_id: number | null; category_source: string | null }>('SELECT category_id, category_source FROM transactions WHERE id = ?', id)!;
  assert.deepEqual({ ...cat(b) }, { category_id: catId('Mercado'), category_source: null });
  assert.equal(cat(d).category_id, catId('Mercado'));
  assert.equal(cat(inc).category_id, null); assert.equal(name(inc).display_name, 'João');
});

test('importação/sincronização já gera o nome de exibição; o nome real fica intacto', async () => {
  const { autoName } = await import('../shared/merchant.ts');
  const rows = [{ date: '2026-11-25', description: 'Pix enviado — Maria Souza Lima', amount: -5000 }, { date: '2026-11-25', description: 'x'.repeat(200), amount: -137 }];
  ledger.importTransactions({ account_id: acc, card_id: null, rows }, 'pluggy');
  const shown = (d: string) => db.get<{ display_name: string | null }>('SELECT display_name FROM transactions WHERE description = ?', d)!.display_name;
  assert.notEqual(autoName(rows[0].description), rows[0].description);
  assert.equal(shown(rows[0].description), autoName(rows[0].description));
  assert.ok((shown(rows[1].description) ?? '').length <= 120);
});

test('excluir conta/cartão apaga as transações vinculadas (e faz backup antes)', async () => {
  const { api } = await import('./routes.ts');
  const express = (await import('express')).default;
  const app = express(); app.use(express.json()); app.use('/api', api);
  app.use((err: Error, _q: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }, _n: unknown) => res.status(400).json({ error: err.message }));
  const server = app.listen(0);
  const del = async (path: string) => (await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api${path}`, { method: 'DELETE' })).json();
  try {
    const other = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('B','checking',0)").lastInsertRowid);
    const card = Number(db.run("INSERT INTO credit_cards (name, issuer, credit_limit, closing_day, due_day) VALUES ('C','X',100000,1,10)").lastInsertRowid);
    const buy = ledger.saveTransaction({ type: 'expense', description: 'Compra no C', amount: 3000, date: '2026-11-05', card_id: card, installments: 3 });
    ledger.saveTransaction({ type: 'invoice_payment', description: 'Pag C', amount: 1000, date: '2026-11-10', card_id: card, account_id: other, invoice_key: '2026-12' });
    const keep = ledger.saveTransaction({ type: 'income', description: 'Fica', amount: 500, date: '2026-11-05', account_id: other });
    const r = await del(`/cards/${card}`);
    assert.equal(r.transactions, 2); assert.ok(r.backup.includes('antes-excluir-cartao'));
    assert.equal(db.get<{ n: number }>('SELECT COUNT(*) n FROM credit_card_installments WHERE transaction_id = ?', buy)!.n, 0);
    ledger.saveTransaction({ type: 'transfer', description: 'Para A', amount: 200, date: '2026-11-06', account_id: other, to_account_id: acc });
    const before = db.get<{ n: number }>('SELECT COUNT(*) n FROM transactions WHERE account_id = ? OR to_account_id = ?', other, other)!.n;
    assert.equal((await del(`/accounts/${other}`)).transactions, before);
    assert.equal(db.get('SELECT 1 FROM transactions WHERE id = ?', keep), undefined);
    assert.equal(db.get('SELECT 1 FROM accounts WHERE id = ?', other), undefined);
  } finally { server.close(); }
});

test('categoria de receita não vai para despesa', () => {
  const id = tx('PREZUNIC 731           RIO DE JANEIR BRA').id;
  db.run("UPDATE transactions SET category_source = 'auto' WHERE id = ?", id);
  assert.equal(cz.applyCategories({ items: [{ ids: [id], category_id: catId('Salário', 'income') }] }).updated, 0);
});

test('a receber: vincular pessoas à transação valida tipo e soma; excluir a transação leva os vínculos', async () => {
  const { api } = await import('./routes.ts');
  const express = (await import('express')).default;
  const app = express(); app.use(express.json()); app.use('/api', api);
  app.use((err: Error, _q: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }, _n: unknown) => res.status(400).json({ error: err.message }));
  const server = app.listen(0);
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json() as { id?: number; error?: string } };
  };
  try {
    const ana = (await call('POST', '/people', { name: ' Ana ', aliases: 'Ana Souza\n\n  João  ' })).body.id!;
    assert.equal(db.get<{ aliases: string }>('SELECT aliases FROM people WHERE id = ?', ana)!.aliases, 'Ana Souza\nJoão');
    const acc2 = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('P','checking',0)").lastInsertRowid);
    const jantar = ledger.saveTransaction({ type: 'expense', description: 'Jantar', amount: 10000, date: '2026-11-05', account_id: acc2 });
    const transf = ledger.saveTransaction({ type: 'transfer', description: 'T', amount: 100, date: '2026-11-05', account_id: acc2, to_account_id: acc });
    assert.equal((await call('PUT', `/transactions/${jantar}/people`, { items: [{ person_id: ana, amount: 10001 }] })).status, 400);
    assert.equal((await call('PUT', `/transactions/${transf}/people`, { items: [{ person_id: ana, amount: 50 }] })).status, 400);
    assert.equal((await call('PUT', `/transactions/${jantar}/people`, { items: [{ person_id: ana, amount: 5000 }] })).status, 200);
    assert.equal((await call('PUT', `/transactions/${jantar}/people`, { items: [{ person_id: ana, amount: 6000 }] })).status, 200);
    assert.deepEqual(db.all<{ amount: number }>('SELECT amount FROM person_links WHERE transaction_id = ?', jantar).map((r) => r.amount), [6000]);
    assert.ok(ledger.loadData().person_links!.some((l) => l.transaction_id === jantar));
    ledger.deleteTransaction(jantar);
    assert.equal(db.get<{ n: number }>('SELECT COUNT(*) n FROM person_links WHERE transaction_id = ?', jantar)!.n, 0);
  } finally { server.close(); }
});

test('resetar apaga os dados do usuário e mantém categorias, regras e preferências', async () => {
  const { resetUserData } = await import('./backup.ts');
  const count = (t: string) => db.get<{ n: number }>(`SELECT COUNT(*) n FROM ${t}`)!.n;
  const cats = count('categories'), rules = count('category_rules');
  assert.ok(count('transactions') > 0 && rules > 0);
  db.run("INSERT INTO app_settings (key, value) VALUES ('theme', 'light') ON CONFLICT(key) DO UPDATE SET value = 'light'");
  const r = resetUserData();
  assert.ok(r.safety.includes('before-reset'));
  for (const t of ['transactions', 'accounts', 'credit_cards', 'credit_card_installments', 'recurring_transactions', 'financial_goals', 'investments', 'tax_income', 'bank_connections'])
    assert.equal(count(t), 0, t);
  assert.equal(count('categories'), cats); assert.equal(count('category_rules'), rules);
  assert.equal(db.get<{ value: string }>("SELECT value FROM app_settings WHERE key = 'theme'")!.value, 'light');
});
