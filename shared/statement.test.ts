import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement } from './statement.ts';

const inter = [
  ' Extrato Conta Corrente ', 'Conta ;123', 'Período ;01/01/2027 a 31/01/2027', 'Saldo ;1.000,00', '',
  'Data Lançamento;Histórico;Descrição;Valor;Saldo',
  '20/01/2027;Resgate;Cdb Porq Obj Banco Inter S A;300,00;1.000,00',
  '15/01/2027;Pagamento efetuado;Fatura cartão Inter;-1.078,46;700,00',
  '15/01/2027;Pagamento efetuado;HINOVA PAY INSTITUICAO;-279,29;1.778,46',
  '10/01/2027;Estorno;Aplicação;80,00;2.057,75',
  '05/01/2027;Aplicação;Cdb Porq Obj;-500,00;1.977,75',
  '02/01/2027;Compra no débito;Padaria;-13,99;2.477,75',
].join('\r\n');

test('extrato Inter: pula o resumo, junta histórico e descrição, classifica linhas especiais', () => {
  const s = parseStatement(inter);
  assert.equal(s.rows.length, 6);
  assert.deepEqual(s.errors, []);
  assert.deepEqual(s.rows.map((r) => r.kind), ['investment', 'card_payment', 'normal', 'investment', 'investment', 'normal']);
  assert.equal(s.rows[5].description, 'Compra no débito — Padaria');
  assert.equal(s.rows[1].amount, -107846);
  assert.equal(s.closingBalance, 100000);
  assert.equal(s.openingBalance, 249174);
});

test('CSV simples (Nubank conta) continua funcionando', () => {
  const s = parseStatement('Data,Valor,Identificador,Descrição\n2027-01-05,-25.90,abc,Uber\n2027-01-06,1500.00,def,Salário');
  assert.deepEqual(s.rows.map((r) => [r.date, r.amount, r.description]), [['2027-01-05', -2590, 'Uber'], ['2027-01-06', 150000, 'Salário']]);
  assert.equal(s.openingBalance, null);
});

test('sem cabeçalho reconhecível gera erro claro', () => {
  assert.throws(() => parseStatement('a;b;c\n1;2;3'), /cabeçalho/);
});
