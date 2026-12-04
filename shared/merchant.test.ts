import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayName, autoName } from './merchant.ts';

test('nome limpo: prefixo do extrato, cidade, códigos de loja e documentos saem', () => {
  assert.equal(displayName('Compra no débito — Pao De Acucar-1629     R. De Janeiro Br'), 'Pão de Açúcar');
  assert.equal(displayName('Compra no débito — Prezunic 731          Rio De Janeirbra'), 'Prezunic');
  assert.equal(displayName('Compra no débito — Padaria Dona Marta     Rio De Janeir Br'), 'Padaria Dona Marta');
  assert.equal(displayName('Compra no débito - Vo Alzira  Rio De Janeir Bra'), 'Vo Alzira');
  assert.equal(displayName('Compra no débito — Reis Radiologia Ltda   Rio De Janeir Br'), 'Reis Radiologia');
  assert.equal(displayName('Compra no débito — Cafe Restaurante Bar B Rio De Janeir Br'), 'Cafe Restaurante Bar');
  assert.equal(displayName('Pix recebido — 12 345 678 Joao Pereira Lima Do'), 'Joao Pereira Lima');
  assert.equal(displayName('Pix enviado — Fernanda Alves Da Silva'), 'Fernanda Alves da Silva');
  assert.equal(displayName('CASA TUXI.'), 'Casa Tuxi');
  assert.equal(displayName('IOF INTERNACIONAL'), 'IOF Internacional');
});

test('intermediadores e marcas conhecidas', () => {
  assert.equal(displayName('Compra no débito — Ifd*64.273.611 Flavia  Rio De Janeir Br'), 'iFood · Flavia');
  assert.equal(displayName('IFD*59.955.622 YAGO DE'), 'iFood · Yago');
  assert.equal(displayName('Compra no débito — Mp *quiosque          Rio De Janeirbra'), 'Quiosque (Mercado Pago)');
  assert.equal(displayName('JIM.COM* THE GUARDIAN'), 'The Guardian (Jim)');
  assert.equal(displayName('EC *MP*MELIMAIS'), 'Meli+ (Mercado Pago)');
  assert.equal(displayName('APPLECOMBILL'), 'Apple');
  assert.equal(displayName('APPLE.COM/BILL'), 'Apple');
  assert.equal(displayName('PRUDENTIAL D*APOL00208'), 'Prudential');
  assert.equal(displayName('DL 99 RIDE             SAO PAULO     BRA'), '99 Corrida');
  assert.equal(displayName('DL           99 RIDE   SAO PAULO     BRA'), '99 Corrida');
  assert.equal(displayName('99APP        99APP     SAO PAULO     BRA'), '99 Corrida');
  assert.equal(displayName('Pix enviado  - 99 Tecnologia Ltda'), '99 Corrida');
  assert.equal(displayName('Pix recebido - 99 Tecnologia Ltda'), '99');
  assert.equal(displayName('Pix enviado  - 99 Food'), '99Food');
  assert.equal(displayName('Compra no débito - 99* 99inapppaymentcaptsao Paulo    Bra'), '99 (pagamento no app)');
  assert.equal(displayName('Compra no débito — Raia221                Rio De Janeir Br'), 'Droga Raia');
});

test('casos sem prefixo de extrato mantêm as duas partes; número sozinho não vira nome', () => {
  assert.equal(displayName('IOF — Global Account'), 'IOF · Global Account');
  assert.equal(displayName('Debito Conta Global De Inv — 08834'), 'Debito Conta Global de Inv');
});

test('formatos de outros bancos: Nubank com "|", Itaú sem separador, Bradesco com ":"', () => {
  assert.equal(displayName('Transferência enviada pelo Pix|Paulo Ribeiro Gomes'), 'Paulo Ribeiro Gomes');
  assert.equal(displayName('Transferência enviada pelo Pix|IFOOD.COM AGENCIA DE RESTAURANTES ONLINE S.A.'), 'iFood');
  assert.equal(displayName('Compra no débito via NuPay|Uber'), 'Uber');
  assert.equal(displayName('Compra no débito|KFC SHP BANGU'), 'KFC');
  assert.equal(displayName('Transferência recebida pelo Pix|99 TECNOLOGIA LTDA'), '99');
  assert.equal(displayName('PIX TRANSF MARIA SOUZA 03/12'), 'Maria Souza');
  assert.equal(displayName('TRANSFERENCIA PIX DES: JOAO DA SILVA 03/12'), 'Joao da Silva');
  assert.equal(autoName('Transferência enviada pelo Pix|Paulo Ribeiro Gomes'), 'Transferência enviada pelo Pix - Paulo Ribeiro Gomes');
});

test('renomear automaticamente mantém o prefixo do extrato', () => {
  assert.equal(autoName('Pix enviado — Fernanda Alves Da Silva'), 'Pix enviado - Fernanda Alves da Silva');
  assert.equal(autoName('Compra no débito - Beatrizdesouza     Nova Iguacu  Bra'), 'Compra no débito - Beatrizdesouza');
  assert.equal(autoName('PIX RECEBIDO - 12 345 678 FULANO DE TAL'), 'Pix recebido - Fulano de Tal');
  assert.equal(autoName('IFD*59.955.622 YAGO DE'), 'iFood · Yago');
  assert.equal(autoName('IOF — Global Account'), 'IOF · Global Account');
});
