import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fin-tax-'));
process.env.FINANCE_DATA_DIR = DIR;
const db = await import('./db.ts');
const ledger = await import('./ledger.ts');
const seed = await import('./seed.ts');
const tax = await import('./tax.ts');
const backup = await import('./backup.ts');

const n = (sql: string, ...p: (string | number)[]) => db.get<{ n: number }>(sql, ...p)!.n;
let acc = 0, inv = 0;

before(() => {
  db.migrate();
  seed.initialize();
  seed.clearDemo();
  acc = Number(db.run("INSERT INTO accounts (name, institution, type, initial_balance) VALUES ('Conta','Banco X','checking',100000)").lastInsertRowid);
  for (const [d, v] of [['2026-01-05', 500000], ['2026-02-05', 520000], ['2025-12-05', 480000]] as const)
    ledger.saveTransaction({ type: 'income', description: `SALARIO EMPRESA ${d.slice(5, 7)}/${d.slice(0, 4)}`, amount: v, date: d, account_id: acc });
  const acc2 = Number(db.run("INSERT INTO accounts (name, type, initial_balance) VALUES ('Poupança','savings',0)").lastInsertRowid);
  ledger.saveTransaction({ type: 'transfer', description: 'Para poupança', amount: 10000, date: '2026-03-01', account_id: acc, to_account_id: acc2 });
  ledger.saveTransaction({ type: 'expense', description: 'Consulta médica Dr. Silva', amount: 30000, date: '2026-04-10', account_id: acc });
  ledger.saveTransaction({ type: 'expense', description: 'Drogaria São Paulo', amount: 5000, date: '2026-04-11', account_id: acc });
  const cls = db.get<{ id: number }>("SELECT id FROM investment_classes WHERE key = 'acao'")!.id;
  inv = Number(db.run("INSERT INTO investments (name, ticker, class_id, start_date) VALUES ('Petrobras PN','PETR4',?, '2026-02-01')", cls).lastInsertRowid);
  db.run("INSERT INTO investment_transactions (investment_id, type, date, quantity, unit_price, amount, fees) VALUES (?, 'buy', '2026-02-01', 10, 10000, 100000, 0)", inv);
  db.run("INSERT INTO investment_transactions (investment_id, type, date, quantity, unit_price, amount, fees) VALUES (?, 'sell', '2026-05-01', 4, 15000, 60000, 0)", inv);
  db.run("INSERT INTO investment_prices (investment_id, date, unit_price, source) VALUES (?, '2026-11-30', 99999, 'manual')", inv);
  db.run("INSERT INTO investment_income (investment_id, type, date, gross, tax, status) VALUES (?, 'dividend', '2026-06-10', 5000, 0, 'received')", inv);
  db.run("INSERT INTO investment_income (investment_id, type, date, gross, tax, status) VALUES (?, 'jcp', '2026-07-10', 2000, 300, 'received')", inv);
});

test('regras dos anos vêm da migração, com fonte e situação', () => {
  const rules = db.all<{ year: number; status: string; source: string }>('SELECT year, status, source FROM tax_rules ORDER BY year');
  assert.deepEqual(rules.map((r) => r.year), [2023, 2024, 2025, 2026]);
  assert.ok(rules.every((r) => r.source));
  assert.equal(rules.find((r) => r.year === 2026)!.status, 'pendente');
});

test('importação: receitas agrupadas e sem classificar, investimentos pelo custo, sem duplicar', () => {
  const r1 = tax.importFromApp(2026, ['receitas', 'investimentos', 'contas']);
  const rec = db.all<{ category: string; gross: number; reviewed: number; months: string }>("SELECT * FROM tax_income WHERE year = 2026 AND origin = 'receita'");
  assert.equal(rec.length, 1);
  assert.equal(rec[0].gross, 1020000);
  assert.equal(rec[0].category, 'nao_classificado');
  assert.equal(rec[0].reviewed, 0);
  assert.deepEqual(JSON.parse(rec[0].months), { '2026-01': 500000, '2026-02': 520000 });
  assert.equal(n("SELECT COUNT(*) n FROM tax_income WHERE description LIKE '%poupança%'"), 0);
  const invInc = db.all<{ category: string; gross: number; tax_withheld: number }>("SELECT * FROM tax_income WHERE origin = 'inv_income' ORDER BY category");
  assert.deepEqual(invInc.map((i) => i.category), ['dividendos', 'jcp']);
  assert.equal(invInc[1].tax_withheld, 300);
  const asset = db.get<{ prev_value: number; curr_value: number; code: string }>("SELECT * FROM tax_assets WHERE origin = 'investimento'")!;
  assert.equal(asset.prev_value, 0);
  assert.equal(asset.curr_value, 60000);
  assert.equal(asset.code, '03.01');
  const gain = db.get<{ cost: number; sale_value: number; category: string }>("SELECT * FROM tax_capital_gains WHERE origin = 'inv_tx'")!;
  assert.equal(gain.cost, 40000); assert.equal(gain.sale_value, 60000); assert.equal(gain.category, 'acao');
  assert.equal(n("SELECT COUNT(*) n FROM tax_assets WHERE origin = 'conta'"), 2);
  assert.equal(db.get<{ code: string }>("SELECT code FROM tax_assets WHERE origin = 'conta' AND category = 'poupanca'")!.code, '04.01');
  assert.equal(r1.receitas.created, 1);
  const before = n('SELECT COUNT(*) n FROM tax_income') + n('SELECT COUNT(*) n FROM tax_assets') + n('SELECT COUNT(*) n FROM tax_capital_gains');
  const r2 = tax.importFromApp(2026, ['receitas', 'investimentos', 'contas']);
  assert.equal(n('SELECT COUNT(*) n FROM tax_income') + n('SELECT COUNT(*) n FROM tax_assets') + n('SELECT COUNT(*) n FROM tax_capital_gains'), before);
  assert.equal(r2.receitas.created, 0); assert.equal(r2.receitas.updated, 1);
  assert.equal(n('SELECT COUNT(*) n FROM tax_import_logs WHERE year = 2026') >= 2, true);
  const id = db.get<{ id: number }>("SELECT id FROM tax_income WHERE origin = 'receita'")!.id;
  tax.saveEntity('income', { category: 'salario', description: 'Salário', payer: 'Empresa', payer_doc: '11.222.333/0001-81', gross: 1020000, tax_withheld: 50000, date: '2026-02-05', reviewed: 1 }, id);
  assert.equal(tax.importFromApp(2026, ['receitas']).receitas.skipped, 1);
  assert.equal(db.get<{ category: string }>('SELECT category FROM tax_income WHERE id = ?', id)!.category, 'salario');
});

test('anos-calendário separados na importação', () => {
  tax.importFromApp(2025, ['receitas']);
  assert.equal(db.get<{ gross: number }>("SELECT gross FROM tax_income WHERE year = 2025 AND origin = 'receita'")!.gross, 480000);
  assert.equal(n("SELECT COUNT(*) n FROM tax_income WHERE year = 2025 AND origin = 'inv_income'"), 0);
  const txs = n('SELECT COUNT(*) n FROM transactions');
  assert.equal(tax.clearUnclassified(2025), 1);
  assert.equal(n('SELECT COUNT(*) n FROM tax_income WHERE year = 2026') > 0, true);
  assert.equal(n('SELECT COUNT(*) n FROM transactions'), txs);
});

test('validação: CPF/CNPJ, retenção e ano', () => {
  assert.throws(() => tax.saveEntity('income', { year: 2026, category: 'salario', description: 'x', payer_doc: '123.456.789-00', gross: 100 }), /CPF\/CNPJ/);
  assert.throws(() => tax.saveEntity('income', { year: 2026, category: 'salario', description: 'x', gross: 100, tax_withheld: 200 }), /retido/);
  assert.throws(() => tax.saveEntity('income', { year: 1990, category: 'salario', description: 'x', gross: 100 }));
  assert.throws(() => tax.saveEntity('nao_existe', {}), /desconhecido/);
});

test('sugestões de dedução: identifica e avisa, sem gravar', () => {
  const s = tax.suggestDeductions(2026);
  const med = s.find((x) => x.description.includes('Consulta'))!;
  assert.equal(med.suggestion, 'medica');
  const farm = s.find((x) => x.description.includes('Drogaria'))!;
  assert.equal(farm.suggestion, 'informativa');
  assert.match(farm.warning, /não são dedutíveis/);
  assert.equal(n('SELECT COUNT(*) n FROM tax_deductions'), 0);
});

test('arquivos: só PDF/PNG/JPEG de verdade', () => {
  const pdf = Buffer.from('%PDF-1.4\n%fake\n').toString('base64');
  assert.equal(tax.checkFile({ name: 'a.pdf', mime: 'application/pdf', data: pdf }).size, 15);
  assert.throws(() => tax.checkFile({ name: 'a.pdf', mime: 'application/pdf', data: Buffer.from('MZ executável').toString('base64') }), /não corresponde/);
  assert.throws(() => tax.checkFile({ name: 'a.exe', mime: 'application/x-msdownload', data: pdf }), /Formato/);
});

test('backup inclui o IR e os comprovantes', () => {
  const blob = Buffer.from('%PDF-1.4 comprovante');
  db.run("INSERT INTO tax_documents (year, kind, name, file_name, mime, size, data) VALUES (2026, 'medico', 'Recibo', 'r.pdf', 'application/pdf', ?, ?)", blob.length, blob);
  const json = JSON.parse(JSON.stringify(backup.exportBackup()));
  assert.ok(json.tables.tax_income.length > 0);
  backup.restoreBackup(json);
  const d = db.get<{ data: Uint8Array }>("SELECT data FROM tax_documents WHERE name = 'Recibo'")!;
  assert.deepEqual(Buffer.from(d.data), blob);
  assert.ok(n('SELECT COUNT(*) n FROM tax_rules') === 4);
});

test('copiar para o ano seguinte não duplica', () => {
  tax.saveEntity('assets', { year: 2026, category: 'veiculo', code: '02.01', description: 'Carro', acquisition_value: 5000000, prev_value: 5000000, curr_value: 5000000 });
  const a = tax.copyToNextYear(2026);
  assert.ok(a.assets >= 2);
  const car = db.get<{ prev_value: number; curr_value: number }>("SELECT * FROM tax_assets WHERE year = 2027 AND description = 'Carro'")!;
  assert.equal(car.prev_value, 5000000); assert.equal(car.curr_value, 5000000);
  const inv27 = db.get<{ curr_value: number | null }>("SELECT * FROM tax_assets WHERE year = 2027 AND category = 'acoes'")!;
  assert.equal(inv27.curr_value, null);
  assert.equal(tax.copyToNextYear(2026).assets, 0);
});

test('persistência: dados gravados no arquivo do banco (como após reiniciar)', () => {
  const other = new DatabaseSync(path.join(DIR, 'finance.db'), { readOnly: true });
  const r = other.prepare("SELECT category, gross FROM tax_income WHERE year = 2026 AND origin = 'receita'").get() as { category: string; gross: number };
  other.close();
  assert.equal(r.category, 'salario');
  assert.equal(r.gross, 1020000);
});
