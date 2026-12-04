import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from './tax.ts';

const CFG2024: T.RuleConfig = {
  brackets: [{ upTo: 2696320, rate: 0, deduct: 0 }, { upTo: 3391980, rate: 7.5, deduct: 202224 }, { upTo: 4501260, rate: 15, deduct: 456623 },
    { upTo: 5597616, rate: 22.5, deduct: 794217 }, { upTo: null, rate: 27.5, deduct: 1074098 }],
  simplified: { rate: 20, cap: 1675434 },
  deductions: { dependent: 227508, educationPerPerson: 356150, pgblPct: 12 },
  obligation: { taxable: 3388800, exemptExclusive: 20000000, assets: 80000000 },
  gains: { acao: { rate: 15, exemptMonthlySales: 2000000, pool: 'comum' }, etf: { rate: 15, pool: 'comum' }, fii: { rate: 20, pool: 'fii' }, cripto: { rate: 15, exemptMonthlySales: 3500000 } },
};
const rule = (year: number, cfg: T.RuleConfig, status: 'validada' | 'pendente' = 'validada'): T.TaxRule => ({ year, config: JSON.stringify(cfg), source: 'teste', source_url: '', status, notes: '', updated_at: '' });
const empty = (): T.TaxData => ({ years: [], rules: [rule(2024, CFG2024)], dependents: [], income: [], deductions: [], assets: [], liabilities: [], gains: [], documents: [], calculations: [], logs: [] });
let id = 0;
const base = (year: number) => ({ id: ++id, year, origin: null, origin_ref: null, created_at: '', updated_at: '' });
const inc = (year: number, category: string, gross: number, tax_withheld = 0, extra: Partial<T.TaxIncome> = {}): T.TaxIncome =>
  ({ ...base(year), category, description: category, payer: 'Empresa', payer_doc: '11.222.333/0001-81', gross, tax_withheld, date: `${year}-06-10`, months: null, reviewed: 1, notes: '', ...extra });
const ded = (year: number, category: string, amount: number, beneficiary = ''): T.TaxDeduction =>
  ({ ...base(year), category, description: category, beneficiary, provider: 'Clínica', provider_doc: '529.982.247-25', amount, date: `${year}-03-01`, payment_method: 'pix', reviewed: 1, notes: '' });
const gain = (year: number, category: string, sale_date: string, sale_value: number, cost: number | null, tax_paid = 0): T.TaxGain =>
  ({ ...base(year), category, description: category, acquisition_date: null, sale_date, cost, sale_value, fees: 0, tax_paid, notes: '' });

test('imposto por faixa (tabela anual 2024)', () => {
  const b = CFG2024.brackets;
  assert.equal(T.progressiveTax(2600000, b), 0);
  assert.equal(T.progressiveTax(3000000, b), 22776);
  assert.equal(T.progressiveTax(5000000, b), 330783);
  assert.equal(T.progressiveTax(10000000, b), 1675902);
  assert.equal(T.progressiveTax(-5, b), 0);
});

test('deduções com limites legais, imposto retido e comparação de modelos', () => {
  const d = empty();
  d.income.push(inc(2024, 'salario', 10000000, 1500000));
  d.deductions.push(ded(2024, 'medica', 1000000), ded(2024, 'educacao', 500000, 'Titular'), ded(2024, 'pgbl', 1500000), ded(2024, 'informativa', 200000));
  d.dependents.push({ ...base(2024), name: 'Filha', cpf: '529.982.247-25', relationship: 'filha', birth_date: null, notes: '' });
  const c = T.calculate(d, 2024);
  assert.equal(c.validated, true);
  const allowed = Object.fromEntries(c.deductionLines.map((l) => [l.key, l.allowed]));
  assert.equal(allowed.educacao, 356150);
  assert.equal(allowed.pgbl, 1200000);
  assert.equal(allowed.dependentes, 227508);
  assert.equal(c.complete!.deductions, 1000000 + 356150 + 1200000 + 227508);
  assert.equal(c.complete!.tax, 910396);
  assert.equal(c.simple!.deductions, 1675434);
  assert.equal(c.simple!.tax, 1215158);
  assert.equal(c.best, 'complete');
  assert.equal(c.complete!.balance, 910396 - 1500000);
});

test('simplificado vence quando há poucas deduções', () => {
  const d = empty();
  d.income.push(inc(2024, 'salario', 5000000));
  const c = T.calculate(d, 2024);
  assert.equal(c.complete!.tax, 330783);
  assert.equal(c.simple!.tax, 143377);
  assert.equal(c.best, 'simple');
});

test('anos-calendário não se misturam e isentos/exclusivos ficam fora da base', () => {
  const d = empty();
  d.income.push(inc(2024, 'salario', 5000000), inc(2023, 'salario', 9000000), inc(2024, 'poupanca', 100000), inc(2024, 'jcp', 50000, 7500), inc(2024, 'nao_classificado', 1000));
  const c = T.calculate(d, 2024);
  assert.equal(c.taxable, 5000000);
  assert.equal(c.exempt, 100000);
  assert.equal(c.exclusive, 50000);
  assert.equal(c.unclassified, 1000);
  assert.equal(c.withheld, 0);
});

test('sem regra ou regra pendente: sem cálculo definitivo', () => {
  const d = empty();
  d.income.push(inc(2030, 'salario', 5000000));
  const c = T.calculate(d, 2030);
  assert.equal(c.complete, null);
  assert.ok(T.alerts(d, 2030, c).some((a) => a.level === 'danger' && /regras/.test(a.text)));
  d.rules.push(rule(2031, CFG2024, 'pendente'));
  const p = T.calculate(d, 2031);
  assert.equal(p.validated, false);
  assert.ok(T.alerts(d, 2031, p).some((a) => a.text === T.NOT_VALIDATED));
  assert.equal(T.parseRule({ ...rule(2032, CFG2024), config: '{"brackets":[]}' }), null);
});

test('redução anual prevista na regra do ano (Lei 15.270/2025)', () => {
  const r = { fullUpTo: 6000000, upTo: 8820000, a: 842973, b: 0.095575 };
  assert.equal(T.reductionFor(5500000, 300000, r), 300000);
  assert.equal(T.reductionFor(7000000, 500000, r), 173948);
  assert.equal(T.reductionFor(10000000, 900000, r), 0);
  assert.equal(T.reductionFor(7000000, 100000, r), 100000);
});

test('ganhos de capital: isenção, compensação, alíquotas por tipo e pendências', () => {
  const d = empty();
  d.gains.push(
    gain(2024, 'acao', '2024-01-10', 1500000, 1200000),
    gain(2024, 'acao', '2024-02-10', 3000000, 2500000, 75000),
    gain(2024, 'etf', '2024-03-10', 1000000, 1200000),
    gain(2024, 'etf', '2024-04-10', 1300000, 1000000),
    gain(2024, 'fii', '2024-05-10', 500000, 400000),
    gain(2024, 'cripto', '2024-06-10', 4000000, 3600000),
    gain(2024, 'cripto', '2024-07-10', 3000000, 2000000),
    gain(2024, 'imovel', '2024-08-10', 50000000, 30000000),
    gain(2024, 'acao', '2024-09-10', 500000, null),
    gain(2023, 'acao', '2024-02-10', 9000000, 1000000),
  );
  const r = T.gainsReport(d, 2024, CFG2024);
  const at = (m: string) => r.months.find((x) => x.month === m)!;
  assert.equal(at('2024-01').tax, 0); assert.equal(at('2024-01').exemptGain, 300000);
  assert.equal(at('2024-02').tax, 75000); assert.equal(at('2024-02').paid, 75000);
  assert.equal(at('2024-03').tax, 0);
  assert.equal(at('2024-04').lossUsed, 200000); assert.equal(at('2024-04').tax, 15000);
  assert.equal(at('2024-05').tax, 20000); assert.equal(at('2024-05').rate, 20);
  assert.equal(at('2024-06').tax, 60000);
  assert.equal(at('2024-07').tax, 0);
  assert.equal(r.pending.length, 2);
  assert.equal(r.tax, 75000 + 15000 + 20000 + 60000);
  assert.equal(T.gainsReport(d, 2024, null).months.length, 0);
});

test('duplicidades, documentos e patrimônio', () => {
  const d = empty();
  const a = inc(2024, 'salario', 100), b = inc(2024, 'salario', 100), c = inc(2024, 'salario', 200);
  assert.deepEqual([...T.duplicates([a, b, c], T.incomeKey)].sort(), [a.id, b.id].sort());
  assert.equal(T.validDoc('529.982.247-25'), true);
  assert.equal(T.validDoc('529.982.247-24'), false);
  assert.equal(T.validDoc('11.222.333/0001-81'), true);
  assert.equal(T.validDoc('111.111.111-11'), false);
  assert.equal(T.maskDoc('52998224725'), '***.982.***-**');
  d.assets.push({ ...base(2024), category: 'veiculo', code: '02.01', description: 'Carro', location: '', doc: '', acquisition_date: '2020-01-01', acquisition_value: 5000000, prev_value: 5000000, curr_value: 5000000, acquisition_form: '', disposal: null, notes: '' },
    { ...base(2024), category: 'imovel', code: '01.12', description: 'Casa', location: '', doc: '', acquisition_date: '2024-05-01', acquisition_value: 30000000, prev_value: null, curr_value: 30000000, acquisition_form: '', disposal: null, notes: '' });
  d.liabilities.push({ ...base(2024), category: 'financiamento', creditor: 'Banco', doc: '', description: 'Casa', contract_date: '2024-05-01', original_value: 20000000, prev_balance: null, curr_balance: 19000000, payments: 1000000, notes: '' });
  const w = T.wealth(d, 2024);
  assert.equal(w.currNet, 35000000 - 19000000);
  assert.equal(w.variation, 16000000 - 5000000);
  assert.equal(w.acquired.n, 1);
});

test('exportação CSV traz cabeçalho e valores do ano', () => {
  const d = empty();
  d.income.push(inc(2024, 'salario', 123456, 1000), inc(2023, 'salario', 999));
  const rows = T.exportRows('income', d, 2024);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][6], 'Valor bruto');
  assert.equal(rows[1][6], '1234,56');
  assert.equal(rows[1][8], '1224,56');
});

test('evolução mensal usa o detalhamento por mês', () => {
  const m = T.incomeByMonth([inc(2024, 'salario', 300, 0, { months: JSON.stringify({ '2024-01': 100, '2024-02': 200 }) }), inc(2024, 'aluguel', 50)], 2024);
  assert.equal(m['2024-01'], 100); assert.equal(m['2024-02'], 200); assert.equal(m['2024-06'], 50);
});
