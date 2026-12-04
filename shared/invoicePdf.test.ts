import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInvoicePdfText } from './invoicePdf.ts';

const sample = [
  'Resumo da fatura', 'Total da sua fatura', 'R$ 400,00', 'Data de Vencimento', '01/12/2027',
  'Despesas da fatura', 'CARTÃO 5364****0001', 'Data Movimentação Beneficiário Valor',
  '01 de nov. 2027 PAGAMENTO ON LINE - + R$ 999,00',
  '19 de nov. 2027 PIX CRED A VISTA FULANO SA R$ 80,00',
  '05 de set. 2027 LOJA X (Parcela 03 de 05) - R$ 187,80',
  '22 de nov. 2027 MERCADO - R$ 152,20',
  '23 de nov. 2027 ESTORNO LOJA Y - + R$ 20,00',
  'Total CARTÃO 5364****0001 R$ 400,00',
  'Próxima fatura', 'Data de corte: 23/12/2027', 'CP PARC LOJA (Parcela 06 de', '12) R$ 44,25',
  'bancointer.com.br',
].join('\n');

test('fatura Inter: itens, parcelas, pagamento anterior e conferência do total', () => {
  const f = parseInvoicePdfText(sample);
  assert.equal(f.dueDate, '2027-12-01');
  assert.equal(f.invoiceKey, '2027-12');
  assert.equal(f.total, 40000);
  assert.equal(f.closingDay, 23);
  assert.equal(f.items.length, 5);
  assert.deepEqual(f.items[0], { date: '2027-11-01', description: 'PAGAMENTO ON LINE', amount: 99900, credit: true, payment: true, installment: null });
  assert.deepEqual(f.items[2], { date: '2027-09-05', description: 'LOJA X', amount: 18780, credit: false, payment: false, installment: { number: 3, total: 5 } });
  assert.equal(f.items[4].payment, false);
  assert.equal(f.totalMatches, true);
});

test('fatura Inter: débito automático é pagamento e a conferência usa "Despesas do mês"', () => {
  const t = [
    'Total da sua fatura', 'R$ 100,00', 'Data de Vencimento', '01/11/2027', 'Despesas do mês R$ 400,00', 'Valor antecipado R$ 300,00',
    'Limite de crédito total:', 'R$ 2.580,00', 'Utilizado:', 'R$ 2.117,35', 'DATA DOCUMENTO', '23/10/2027',
    'Despesas da fatura',
    '01 de out. 2027 PAGTO DEBITO AUTOMATICO - + R$ 1.159,32',
    '20 de set. 2027 DEB AUT PARCIAL - + R$ 298,07',
    '02 de set. 2027 LOJA (Parcela 01 de 02) - + R$ 300,00',
    '27 de ago. 2027 LOJA (Parcela 01 de 02) - R$ 150,00',
    '27 de ago. 2027 LOJA (Parcela 02 de 02) - R$ 150,00',
    '10 de set. 2027 PADARIA - R$ 100,00', 'inter',
  ].join('\n');
  const f = parseInvoicePdfText(t);
  assert.deepEqual(f.items.map((i) => i.payment), [true, true, false, false, false, false]);
  assert.equal(f.charges, 40000);
  assert.equal(f.prepaid, 30000);
  assert.equal(f.creditLimit, 258000);
  assert.equal(f.usedAtClosing, 211735);
  assert.equal(f.closingDate, '2027-10-23');
  assert.equal(f.totalMatches, true);
});

test('PDF de outro formato é recusado com mensagem clara', () => {
  assert.throws(() => parseInvoicePdfText('Fatura do banco X'), /não reconhecido/);
});
