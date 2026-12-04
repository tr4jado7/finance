import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, type Tx, type PersonLink } from './finance.ts';
import { peopleView, repaymentSuggestions, matchesPerson, chargeText } from './people.ts';

let n = 1;
const tx = (p: Partial<Tx>): Tx => ({ id: n++, type: 'expense', description: 't', amount: 0, date: '2027-01-01', category_id: 1, account_id: 1, to_account_id: null, card_id: null, installments: 1, invoice_key: null, refund_of: null, recurring_id: null, recurring_date: null, external_id: null, notes: '', is_demo: 0, created_at: '', ...p });
const ana = { id: 1, name: 'Ana Souza', aliases: 'Joao Souza', created_at: '' };

test('a receber: parte da pessoa sai da despesa, pagamento dela sai da receita; pagamentos abatem as dívidas mais antigas', () => {
  const jantar = tx({ amount: 20000, date: '2027-01-05' }), uber = tx({ amount: 3000, date: '2027-01-10', card_id: 1, account_id: null });
  const pix = tx({ type: 'income', description: 'Pix recebido - Ana Souza Lima', amount: 12000, date: '2027-01-12' });
  const salario = tx({ type: 'income', description: 'Salário', amount: 500000, date: '2027-01-05', category_id: 2 });
  const links: PersonLink[] = [
    { id: 1, person_id: 1, transaction_id: jantar.id, amount: 10000 },
    { id: 2, person_id: 1, transaction_id: uber.id, amount: 3000 },
    { id: 3, person_id: 1, transaction_id: pix.id, amount: 12000 },
  ];
  const data = { transactions: [jantar, uber, pix, salario], people: [ana], person_links: links };
  const s = summarize(data, '2027-01-01', '2027-01-31');
  assert.deepEqual([s.expense, s.debit, s.credit, s.income], [10000, 10000, 0, 500000]);
  const [v] = peopleView(data, '2027-01-31');
  assert.deepEqual([v.owed, v.paid, v.balance], [13000, 12000, 1000]);
  assert.deepEqual(v.items.map((i) => i.open), [0, 1000]);
  assert.equal(v.oldestOpen, '2027-01-10');
  assert.match(chargeText(v, (c) => `R$${c / 100}`, (d) => d, (t) => t.description), /restante de R\$30\)\nTotal: R\$10$/);
});

test('sugestão de pagamento: Pix com o nome (ou apelido) de quem deve, depois da dívida, até o saldo', () => {
  assert.ok(matchesPerson('Pix recebido - Ana Souza Lima', ana));
  assert.ok(matchesPerson('PIX RECEBIDO - JOÃO SOUZA', ana));
  assert.ok(!matchesPerson('Pix recebido - Ana Lima', ana));
  const divida = tx({ amount: 5000, date: '2027-02-01' });
  const antes = tx({ type: 'income', description: 'Pix recebido - Ana Souza', amount: 9000, date: '2027-01-20' });
  const depois = tx({ type: 'income', description: 'Pix recebido - Ana Souza', amount: 9000, date: '2027-02-03' });
  const outro = tx({ type: 'income', description: 'Pix recebido - Bia', amount: 9000, date: '2027-02-03' });
  const data = { transactions: [divida, antes, depois, outro], people: [ana], person_links: [{ id: 1, person_id: 1, transaction_id: divida.id, amount: 5000 }] };
  const sug = (d: typeof data) => repaymentSuggestions(d, peopleView(d, '2027-02-28'));
  assert.deepEqual(sug(data).map((x) => [x.tx.id, x.amount]), [[depois.id, 5000]]);
  data.person_links.push({ id: 2, person_id: 1, transaction_id: depois.id, amount: 5000 });
  assert.deepEqual(sug(data), []);
});

test('parcelado: a pessoa deve só as parcelas que já venceram; a cobrança traz a parcela do mês', () => {
  const compra = tx({ amount: 30000, date: '2027-01-20', card_id: 1, account_id: null, installments: 3, description: 'Loja' });
  const installments = [[1, 10001, '2027-02'], [2, 9999, '2027-03'], [3, 10000, '2027-04']]
    .map(([number, amount, invoice_key], k) => ({ id: k + 1, transaction_id: compra.id, card_id: 1, number: number as number, total: 3, amount: amount as number, invoice_key: invoice_key as string }));
  const data = { transactions: [compra], installments, people: [ana], person_links: [{ id: 1, person_id: 1, transaction_id: compra.id, amount: 15000 }] };
  const at = (today: string) => peopleView(data, today)[0];
  assert.deepEqual([at('2027-01-31').balance, at('2027-01-31').upcoming], [0, 15000]);
  assert.deepEqual(at('2027-01-31').upcomingItems.map((i) => [i.due, i.parcel?.number, i.open]), [['2027-02', 1, 5001], ['2027-03', 2, 4999], ['2027-04', 3, 5000]]);
  const mar = at('2027-03-10');
  assert.deepEqual(mar.items.map((i) => [i.parcel?.number, i.amount]), [[1, 5001], [2, 4999]]);
  assert.deepEqual([mar.balance, mar.upcoming], [10000, 5000]);
  const text = chargeText(mar, (c) => `R$${c / 100}`, (d) => d, (t) => t.description);
  assert.match(text, /Loja \(parcela 2\/3\): R\$49\.99/);
  assert.match(text, /Total: R\$100$/);
  assert.equal(at('2027-04-01').items.reduce((s, i) => s + i.amount, 0), 15000);
});

test('compra à vista no cartão depois do fechamento só é devida no mês de vencimento da fatura', () => {
  const mercado = tx({ amount: 12000, date: '2027-01-28', card_id: 1, account_id: null, description: 'Mercado' });
  const installments = [{ id: 1, transaction_id: mercado.id, card_id: 1, number: 1, total: 1, amount: 12000, invoice_key: '2027-03' }];
  const data = { transactions: [mercado], installments, people: [ana], person_links: [{ id: 1, person_id: 1, transaction_id: mercado.id, amount: 6000 }] };
  const jan = peopleView(data, '2027-01-31')[0];
  assert.deepEqual([jan.balance, jan.upcoming], [0, 6000]);
  const mar = peopleView(data, '2027-03-02')[0];
  assert.deepEqual([mar.balance, mar.items[0].parcel], [6000, null]);
});
