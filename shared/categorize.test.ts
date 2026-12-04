import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCategorizer, merchantKey, rulePattern, type CatInfo } from './categorize.ts';

const CATS: CatInfo[] = [
  { id: 1, name: 'Alimentação', kind: 'expense' }, { id: 2, name: 'Mercado', kind: 'expense' }, { id: 3, name: 'Transporte', kind: 'expense' },
  { id: 4, name: 'Combustível', kind: 'expense' }, { id: 9, name: 'Compras', kind: 'expense' }, { id: 6, name: 'Saúde', kind: 'expense' },
  { id: 15, name: 'Outros', kind: 'expense' }, { id: 16, name: 'Salário', kind: 'income' }, { id: 21, name: 'Outros', kind: 'income' },
];

test('chave do estabelecimento ignora prefixo do extrato, cidade e números', () => {
  assert.equal(merchantKey('Compra no débito — Prezunic 731          Rio De Janeir Bra'), 'prezunic');
  assert.equal(merchantKey('PREZUNIC 731           RIO DE JANEIR BRA'), 'prezunic');
  assert.equal(merchantKey('Compra no débito — Pao De Acucar-1629    R. De Janeirobra'), 'paodeacucar');
  assert.equal(merchantKey('PAO DE ACUCAR-1629     R. DE JANEI'), 'paodeacucar');
  assert.equal(merchantKey('Pix enviado — Maria Aparecida Santos Lima'), 'mariaaparecidasantos');
  assert.equal(rulePattern('Compra no débito — Posto Esso            Rio De Janeirbra'), 'posto esso');
  assert.equal(merchantKey('Compra no débito - Beatrizdesouza     Nova Iguacu  Bra'), 'beatrizdesouza');
  assert.equal(merchantKey('Compra no débito - Devoc Comercio De Alimitaguai      Bra'), 'devoccomerciode');
});

test('Nubank ("Prefixo|Nome") e outros bancos: cada estabelecimento/pessoa tem sua chave, não o prefixo', () => {
  assert.equal(merchantKey('Transferência enviada pelo Pix|Paulo Ribeiro Gomes'), 'pauloribeirogomes');
  assert.equal(merchantKey('Transferência enviada pelo Pix|IFOOD.COM AGENCIA DE RESTAURANTES ONLINE S.A.'), 'ifoodcomagencia');
  assert.equal(merchantKey('Compra no débito via NuPay|Uber'), 'uber');
  assert.equal(merchantKey('Estorno - Compra no débito via NuPay|Uber'), 'uber');
  assert.equal(merchantKey('Reembolso recebido pelo Pix|Fulano Silva'), 'fulanosilva');
  assert.equal(merchantKey('Compra no débito|KFC SHP BANGU'), 'kfcshpbangu');
  assert.equal(merchantKey('PIX TRANSF MARIA SOUZA 03/12'), 'mariasouza');
  assert.equal(merchantKey('TRANSFERENCIA PIX DES: JOAO DA SILVA 03/12'), 'joaodasilva');
  const cats = [...CATS, { id: 30, name: 'Delivery', kind: 'expense' }, { id: 32, name: 'Transporte por app', kind: 'expense' },
    { id: 40, name: 'Pix enviado', kind: 'expense' }, { id: 41, name: 'Pix recebido', kind: 'income' }] as CatInfo[];
  const c = buildCategorizer(cats, [], [['Transferência enviada pelo Pix|IFOOD.COM AGENCIA DE RESTAURANTES ONLINE S.A.', 'expense', 30]]);
  assert.deepEqual(c.suggest('Transferência enviada pelo Pix|Paulo Ribeiro Gomes', 'expense'), { category_id: 40, source: 'forma de pagamento' });
  assert.equal(c.suggest('Compra no débito via NuPay|Uber', 'expense')?.category_id, 32);
  assert.equal(c.suggest('Transferência recebida pelo Pix|Fulano', 'income')?.category_id, 41);
});

test('palavras-chave com a ordem certa (Mercado Livre não é supermercado)', () => {
  const c = buildCategorizer(CATS, [], []);
  const cat = (d: string, k: 'income' | 'expense' = 'expense') => c.suggest(d, k)?.category_id;
  assert.equal(cat('Compra no débito — Prezunic 731  Rio De Janeir Bra'), 2);
  assert.equal(cat('Compra no débito — Ifd*anderson Silva Do  Rio De Janeir Bra'), 1);
  assert.equal(cat('MERCADOLIVRE*2PRODUTOS  JUNDIA BRA'), 9);
  assert.equal(cat('Compra no débito — Posto Esso   Rio De Janeirbra'), 4);
  assert.equal(cat('99APP *99App'), 3);
  assert.equal(cat('DROGARIA PACHECO'), 6);
  assert.equal(cat('Pix enviado — Maria Aparecida'), undefined);
  assert.equal(cat('PAGAMENTO SALARIO EMPRESA X', 'income'), 16);
  assert.equal(c.suggest('Prezunic', 'income'), null);
});

test('categorias específicas quando existem; sem elas, a geral', () => {
  const specific = [...CATS, { id: 30, name: 'Delivery', kind: 'expense' }, { id: 31, name: 'Farmácia', kind: 'expense' }, { id: 32, name: 'Transporte por app', kind: 'expense' },
    { id: 33, name: 'Transporte público', kind: 'expense' }, { id: 34, name: 'Juros, IOF e encargos', kind: 'expense' }, { id: 35, name: 'Entregas por aplicativo', kind: 'income' }] as CatInfo[];
  const c = buildCategorizer(specific, [], []);
  assert.equal(c.suggest('Compra no débito — Ifd*anderson Silva Do  Rio', 'expense')?.category_id, 30);
  assert.equal(c.suggest('DROGARIA PACHECO', 'expense')?.category_id, 31);
  assert.equal(c.suggest('99APP *99App', 'expense')?.category_id, 32);
  assert.equal(c.suggest('Compra Meio De Transporte — No Estabelecimento Metro Rj', 'expense')?.category_id, 33);
  assert.equal(c.suggest('ENCARGOS ROTATIVO', 'expense')?.category_id, 34);
  assert.equal(c.suggest('Pix recebido — Ifood.com Agencia De Restaurantes Online', 'income')?.category_id, 35);
  assert.equal(c.suggest('Padaria Dona Marta', 'expense')?.category_id, 1);
  assert.equal(c.suggest('Pix enviado — Ifoodcom Agencia De Restaurantes Online Sa', 'expense')?.category_id, 30);
  assert.equal(c.suggest('Pix recebido — Ifoodcom Agencia De Restaurantes Online Sa', 'income')?.category_id, 35);
  assert.equal(c.suggest('Compra no débito — Raia221                Rio De Janeir Bra', 'expense')?.category_id, 31);
});

test('forma de pagamento (Pix, TED, boleto…) só quando nada mais identifica', () => {
  const cats = [...CATS, { id: 40, name: 'Pix enviado', kind: 'expense' }, { id: 41, name: 'Pix recebido', kind: 'income' }, { id: 42, name: 'Boletos', kind: 'expense' },
    { id: 43, name: 'TED/DOC recebido', kind: 'income' }, { id: 44, name: 'Transferência entre minhas contas', kind: 'expense' }, { id: 45, name: 'Reembolso', kind: 'income' }] as CatInfo[];
  const c = buildCategorizer(cats, [], [['Pix enviado — Maria Souza', 'expense', 1]]);
  assert.deepEqual(c.suggest('Pix enviado — Maria Aparecida', 'expense'), { category_id: 40, source: 'forma de pagamento' });
  assert.deepEqual(c.suggest('Pix recebido — Carlos Eduardo', 'income'), { category_id: 41, source: 'forma de pagamento' });
  assert.equal(c.suggest('Pix enviado — 99 Food', 'expense')?.source, 'palavra-chave');
  assert.equal(c.suggest('Pix enviado — Maria Souza', 'expense')?.source, 'histórico');
  assert.equal(c.suggest('Pagamento de Título — HINOVA PAY', 'expense')?.category_id, 42);
  assert.equal(c.suggest('Transferência recebida — Fulano', 'income')?.category_id, 43);
  assert.equal(c.suggest('Depósito — Global Account', 'expense')?.category_id, 44);
  assert.equal(c.suggest('Pix enviado devolvido — Pix Marketplace', 'income')?.category_id, 45);
});

test('prioridade: regra > histórico > código da loja > palavra-chave; "Outros" não ensina nada', () => {
  const history: [string, 'income' | 'expense', number][] = [
    ['Compra no débito — Prezunic 731  Rio De Janeir Bra', 'expense', 1],
    ['Pix enviado — Maria Aparecida Santos Lima', 'expense', 15],
  ];
  const c = buildCategorizer(CATS, [{ id: 1, pattern: 'posto esso', kind: 'expense', category_id: 3 }], history);
  assert.deepEqual(c.suggest('PREZUNIC 731   RIO DE JANEIR BRA', 'expense'), { category_id: 1, source: 'histórico' });
  assert.deepEqual(c.suggest('Posto Esso  Rio', 'expense'), { category_id: 3, source: 'regra' });
  assert.equal(c.suggest('Pix enviado — Maria Aparecida Santos Lima', 'expense'), null);
  assert.deepEqual(c.suggest('Loja qualquer', 'expense', 5411), { category_id: 2, source: 'código da loja' });
});
