import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionAt, xirr, chain, benchmarkReturn, monthlyReturns, concentration, type InvData, type Investment, type InvTx, type InvPrice, type InvIncome } from './investments.ts';

const inv = (id: number): Investment => ({ id, name: 'A' + id, ticker: '', class_id: 1, institution_id: null, issuer: '', rate_type: null, cdi_pct: null, fixed_rate: null, index_name: null, maturity_date: null, liquidity: '', grace_date: null, start_date: '2027-01-01', notes: '' });
let n = 1;
const tx = (p: Partial<InvTx>): InvTx => ({ id: n++, investment_id: 1, type: 'buy', date: '2027-01-01', quantity: null, unit_price: null, amount: 0, fees: 0, account_id: null, bank_tx_id: null, transfer_group: null, notes: '', ...p });
const price = (p: Partial<InvPrice>): InvPrice => ({ id: n++, investment_id: 1, date: '2027-01-01', unit_price: null, value: null, source: 'manual', created_at: '', ...p });
const income = (p: Partial<InvIncome>): InvIncome => ({ id: n++, investment_id: 1, type: 'dividend', date: '2027-01-01', gross: 0, tax: 0, status: 'received', account_id: null, bank_tx_id: null, notes: '', ...p });
const data = (p: Partial<InvData>): InvData => ({ investments: [inv(1)], investment_classes: [], investment_institutions: [], investment_transactions: [], investment_prices: [], investment_income: [], investment_events: [], investment_benchmarks: [], ...p });

test('ações: preço médio com compras, venda realiza lucro e mantém o preço médio', () => {
  const d = data({
    investment_transactions: [
      tx({ date: '2027-01-05', quantity: 100, unit_price: 1000, amount: 100000, fees: 500 }),
      tx({ date: '2027-02-05', quantity: 100, unit_price: 1200, amount: 120000 }),
      tx({ type: 'sell', date: '2027-03-05', quantity: 50, unit_price: 1500, amount: 75000, fees: 300 }),
    ],
    investment_prices: [price({ date: '2027-03-31', unit_price: 1400 })],
    investment_income: [income({ date: '2027-03-15', gross: 2000, tax: 0 }), income({ date: '2027-04-15', gross: 9999, status: 'expected' })],
  });
  const before = positionAt(inv(1), d, '2027-02-28');
  assert.equal(before.qty, 200);
  assert.equal(before.cost, 220500);
  assert.equal(Math.round(before.avgPrice!), 1103);
  const p = positionAt(inv(1), d, '2027-04-30');
  assert.equal(p.qty, 150);
  assert.equal(p.cost, 220500 - Math.round(220500 * 0.25));
  assert.equal(Math.round(p.avgPrice!), 1103);
  assert.equal(p.realized, 75000 - 300 - Math.round(220500 * 0.25));
  assert.equal(p.value, 150 * 1400);
  assert.equal(p.income, 2000);
  assert.equal(p.result, p.value - p.cost + p.realized + 2000);
});

test('renda fixa: aportes, valorização informada e retirada parcial', () => {
  const d = data({
    investment_transactions: [
      tx({ type: 'contribution', date: '2027-01-10', amount: 100000 }),
      tx({ type: 'contribution', date: '2027-03-10', amount: 50000 }),
      tx({ type: 'withdrawal', date: '2027-04-10', amount: 40000 }),
    ],
    investment_prices: [price({ date: '2027-02-28', value: 102000 })],
  });
  assert.equal(positionAt(inv(1), d, '2027-02-28').value, 102000);
  const mar = positionAt(inv(1), d, '2027-03-31');
  assert.equal(mar.value, 152000);
  const apr = positionAt(inv(1), d, '2027-04-30');
  assert.equal(apr.value, 112000);
  assert.equal(apr.cost, 150000 - Math.round(150000 * (40000 / 152000)));
  assert.ok(apr.realized > 0);
  assert.equal(positionAt(inv(1), data({ investment_transactions: [tx({ type: 'contribution', amount: 5000 })] }), '2027-12-31').value, 5000);
});

test('XIRR, encadeamento (TWR) e comparação com índice', () => {
  assert.equal(xirr([{ date: '2027-01-01', amount: -100000 }]), null);
  const r = xirr([{ date: '2027-01-01', amount: -100000 }, { date: '2028-01-01', amount: 110000 }])!;
  assert.ok(Math.abs(r - 0.10) < 0.001);
  assert.ok(Math.abs(chain([0.01, 0.02])! - 0.0302) < 1e-9);
  assert.equal(chain([0.01, null]), null);
  const bench = [{ code: 'CDI' as const, month: '2027-01', pct: 1, source: 'manual', updated_at: '' }, { code: 'CDI' as const, month: '2027-02', pct: 1, source: 'manual', updated_at: '' }];
  assert.ok(Math.abs(benchmarkReturn(bench, 'CDI', ['2027-01', '2027-02'])! - 0.0201) < 1e-9);
  assert.equal(benchmarkReturn(bench, 'CDI', ['2027-01', '2027-03']), null);
});

test('rentabilidade mensal desconta aportes (não confunde aporte com ganho)', () => {
  const d = data({
    investment_transactions: [tx({ type: 'contribution', date: '2027-01-01', amount: 100000 }), tx({ type: 'contribution', date: '2027-02-15', amount: 100000 })],
    investment_prices: [price({ date: '2027-01-31', value: 101000 }), price({ date: '2027-02-28', value: 202010 })],
  });
  const m = monthlyReturns(d, '2027-02-28');
  assert.equal(m.length, 2);
  assert.ok(Math.abs(m[0].pct! - 0.01) < 0.0005);
  assert.ok(m[1].pct! > 0 && m[1].pct! < 0.02);
});

test('concentração', () => {
  assert.equal(concentration([100]).level, 'alta');
  assert.equal(concentration([10, 10, 10, 10, 10, 10, 10, 10]).level, 'baixa');
});
