import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectRecurrences, normalizeDescription } from './recurrence.ts';
import type { Recurring, Tx } from './finance.ts';

let id = 1;
const tx = (p: Partial<Tx>): Tx => ({ id: id++, type: 'expense', description: 'x', amount: 1000, date: '2027-01-01', category_id: 3, account_id: 1, to_account_id: null, card_id: null, installments: 1, invoice_key: null, refund_of: null, recurring_id: null, recurring_date: null, external_id: null, notes: '', is_demo: 0, created_at: '', ...p });
const monthly = (desc: string, day: number, amount: number, months: string[], extra: Partial<Tx> = {}) =>
  months.map((m) => tx({ description: desc, amount, date: `${m}-${String(day).padStart(2, '0')}`, ...extra }));
const M = ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'];

test('encontra assinatura mensal e separa duas assinaturas com a mesma descrição; receitas não entram', () => {
  const txs = [
    ...monthly('APPLE.COM/BILL', 10, 590, M, { card_id: 2, account_id: null }),
    ...monthly('APPLE.COM/BILL', 11, 2490, M, { card_id: 2, account_id: null }),
    ...monthly('Pix recebido — Empresa X', 5, 650000, M, { type: 'income' }),
    tx({ description: 'Padaria', date: '2027-03-02' }), tx({ description: 'Padaria', date: '2027-05-20' }),
  ];
  const s = detectRecurrences(txs, [], '2027-06-20');
  assert.deepEqual(s.map((x) => [x.name, x.amount, x.frequency, x.next_date]).sort(), [
    ['APPLE.COM/BILL', 2490, 'monthly', '2027-07-11'],
    ['APPLE.COM/BILL', 590, 'monthly', '2027-07-10'],
  ].sort());
  const apple = s.find((x) => x.amount === 590)!;
  assert.equal(apple.card_id, 2);
  assert.equal(apple.account_id, null);
  assert.equal(apple.confidence, 'alta');
});

test('valor variável é sinalizado; gasto que parou e já cadastrado ficam de fora; ignoradas não voltam', () => {
  const luz = [...monthly('CONTA LUZ', 15, 18000, M.slice(0, 5)), tx({ description: 'CONTA LUZ', amount: 21000, date: '2027-06-15' })];
  const parou = monthly('STREAMING', 3, 3990, M.slice(0, 3));
  const aluguel = monthly('Pix enviado — Locador', 8, 180000, M);
  const existing: Recurring[] = [{ id: 1, name: 'Aluguel', type: 'expense', amount: 180000, category_id: null, account_id: 1, card_id: null, frequency: 'monthly', interval_days: null, start_date: '2027-01-08', next_date: '2027-07-08', end_date: null, active: 1, is_demo: 0 }];
  let s = detectRecurrences([...luz, ...parou, ...aluguel], existing, '2027-06-20');
  assert.equal(s.length, 1);
  assert.equal(s[0].name, 'CONTA LUZ');
  assert.equal(s[0].variable, true);
  assert.equal(s[0].confidence, 'média');
  s = detectRecurrences([...luz], [], '2027-06-20', [s[0].key]);
  assert.equal(s.length, 0);
});

test('semanal e quinzenal; parcelas, transferências e lançamentos de recorrência são ignorados', () => {
  const weekly = Array.from({ length: 8 }, (_, i) => tx({ description: 'Feira', amount: 5000, date: new Date(Date.UTC(2027, 4, 1 + 7 * i)).toISOString().slice(0, 10) }));
  const parcel = monthly('LOJA', 2, 10000, M, { installments: 10, card_id: 2, account_id: null });
  const fromRec = monthly('Academia', 10, 9990, M, { recurring_id: 9 });
  const s = detectRecurrences([...weekly, ...parcel, ...fromRec], [], '2027-06-20');
  assert.deepEqual(s.map((x) => [x.name, x.frequency]), [['Feira', 'weekly']]);
  assert.ok(s[0].next_date > '2027-06-20');
});

test('assinatura nova com 2 cobranças iguais entra com confiança baixa; descrições diferentes não são juntadas', () => {
  const nova = monthly('ANTHROPIC* CLAUDE SUB', 22, 11000, ['2027-05', '2027-06'], { card_id: 2, account_id: null });
  const uber = monthly('Uber', 3, 600, ['2027-05', '2027-06']);
  const guardian = [
    tx({ description: 'Compra no débito — Jim.com* The Guardian Rio De Janeir Bra', amount: 6000, date: '2027-02-19' }),
    tx({ description: 'Compra no débito — Jim.com* The Guardian Rio De Janeir Bra', amount: 6000, date: '2027-03-10' }),
    tx({ description: 'JIM.COM* THE GUARDIAN', amount: 6000, date: '2027-04-13', card_id: 2, account_id: null }),
    tx({ description: 'Compra no débito — Jim.com* The Guardian Rio De Janeirbra', amount: 6000, date: '2027-05-19' }),
    tx({ description: 'INFPAY* THE GUARDIAN', amount: 6000, date: '2027-06-18', card_id: 2, account_id: null }),
  ];
  const s = detectRecurrences([...nova, ...uber, ...guardian], [], '2027-06-25');
  const s2 = detectRecurrences([...nova, ...uber, ...guardian, tx({ description: 'Pix enviado — Fulano', amount: 6000, date: '2027-06-20' })], [], '2027-06-25');
  for (const r of [s, s2])
    assert.deepEqual(r.map((x) => [x.name, x.confidence, x.frequency]), [['ANTHROPIC* CLAUDE SUB', 'baixa', 'monthly']]);
});

test('Pix enviado mensal com a mesma descrição é despesa recorrente; recebido nunca', () => {
  const enviado = monthly('Pix enviado — Diarista', 22, 30000, M.slice(1));
  const recebido = monthly('Pix recebido — Carlos', 22, 30000, M.slice(1), { type: 'income' });
  const s = detectRecurrences([...enviado, ...recebido], [], '2027-06-25');
  assert.deepEqual(s.map((x) => [x.name, x.type]), [['Pix enviado — Diarista', 'expense']]);
});

test('normalização agrupa variações da mesma descrição', () => {
  assert.equal(normalizeDescription('DL*99 Ride'), normalizeDescription('DL *99 Ride'));
  assert.equal(normalizeDescription('Pagamento Ação 12/05'), 'pagamento acao');
});

test('sugestão usa o nome de exibição; recorrência salva com esse nome conta como já cadastrada', () => {
  const net = monthly('NETFLIX.COM SAO PAULO BRA', 8, 4490, M, { card_id: 2, account_id: null, display_name: 'Netflix' });
  const s = detectRecurrences(net, [], '2027-06-20');
  assert.deepEqual(s.map((x) => x.name), ['Netflix']);
  const saved = { id: 1, name: 'Netflix', type: 'expense', amount: 9999, category_id: 3, account_id: null, card_id: 2, frequency: 'monthly',
    interval_days: null, start_date: '2027-01-01', next_date: '2027-07-20', end_date: null, active: 1, is_demo: 0 } satisfies Recurring;
  assert.deepEqual(detectRecurrences(net, [saved], '2027-06-20'), []);
});

