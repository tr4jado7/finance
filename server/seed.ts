import { get, run, transaction, getSetting, setSetting } from './db.ts';
import { saveTransaction, runRecurring, loadData } from './ledger.ts';
import { addDays, addMonthsKey, monthKey, todayISO, dateIn, cardInvoices } from '../shared/finance.ts';
import { saveEntity } from './tax.ts';

const DEMO_INSTITUTIONS = ['Nubank', 'XP Investimentos', 'Mercado Bitcoin'];
const DEMO_TAX_TABLES = ['tax_dependents', 'tax_income', 'tax_deductions', 'tax_assets', 'tax_liabilities', 'tax_capital_gains'];

const EXPENSE_CATEGORIES: [string, string, string][] = [
  ['Alimentação', 'utensils', '#f97316'], ['Mercado', 'shopping-cart', '#eab308'], ['Transporte', 'bus', '#3b82f6'],
  ['Combustível', 'fuel', '#0ea5e9'], ['Moradia', 'home', '#8b5cf6'], ['Saúde', 'heart-pulse', '#ef4444'],
  ['Educação', 'graduation-cap', '#14b8a6'], ['Assinaturas', 'repeat', '#a855f7'], ['Compras', 'shopping-bag', '#ec4899'],
  ['Lazer', 'gamepad-2', '#22c55e'], ['Viagens', 'plane', '#06b6d4'], ['Contas', 'receipt', '#64748b'],
  ['Pets', 'paw-print', '#d97706'], ['Impostos', 'landmark', '#94a3b8'], ['Outros', 'tag', '#71717a'],
];
const INCOME_CATEGORIES: [string, string, string][] = [
  ['Salário', 'briefcase', '#22c55e'], ['Freelance', 'laptop', '#10b981'], ['Investimentos', 'trending-up', '#84cc16'],
  ['Reembolso', 'undo-2', '#06b6d4'], ['Vendas', 'store', '#f59e0b'], ['Outros', 'tag', '#71717a'],
];

export function initialize() {
  if (getSetting('initialized')) return;
  transaction(() => {
    for (const [name, icon, color] of EXPENSE_CATEGORIES)
      run('INSERT OR IGNORE INTO categories (name, kind, icon, color) VALUES (?,?,?,?)', name, 'expense', icon, color);
    for (const [name, icon, color] of INCOME_CATEGORIES)
      run('INSERT OR IGNORE INTO categories (name, kind, icon, color) VALUES (?,?,?,?)', name, 'income', icon, color);
    for (const [k, v] of Object.entries({ theme: 'dark', date_format: 'dd/MM/yyyy', hide_values: '0', overall_budget: '', notify_budget: '1', notify_invoices: '1', notify_backup: '1' }))
      setSetting(k, v);
    seedDemo();
    setSetting('initialized', new Date().toISOString());
  });
  console.log('Banco criado com categorias padrão e dados de demonstração.');
}

function seedDemo() {
  const today = todayISO();
  const cat = (name: string, kind = 'expense') => get<{ id: number }>('SELECT id FROM categories WHERE name = ? AND kind = ?', name, kind)!.id;
  const ins = (sql: string, ...p: (string | number | null)[]) => Number(run(sql, ...p).lastInsertRowid);
  const start = dateIn(addMonthsKey(monthKey(today), -4), 1);

  const itau = ins("INSERT INTO accounts (name, institution, type, initial_balance, color, is_demo, created_at) VALUES ('Conta Corrente','Itaú','checking',350000,'#f97316',1,?)", start);
  const nu = ins("INSERT INTO accounts (name, institution, type, initial_balance, color, is_demo, created_at) VALUES ('Conta','Nubank','payment',120000,'#8b5cf6',1,?)", start);
  const poup = ins("INSERT INTO accounts (name, institution, type, initial_balance, color, is_demo, created_at) VALUES ('Poupança','Caixa','savings',800000,'#0ea5e9',1,?)", start);
  const cash = ins("INSERT INTO accounts (name, institution, type, initial_balance, color, is_demo, created_at) VALUES ('Carteira','Dinheiro','cash',15000,'#22c55e',1,?)", start);

  const roxo = ins("INSERT INTO credit_cards (name, issuer, brand, last4, credit_limit, closing_day, due_day, pay_account_id, color, is_primary, is_demo) VALUES ('Roxinho','Nubank','Mastercard','4821',800000,3,10,?,'#7c3aed',1,1)", nu);
  const inter = ins("INSERT INTO credit_cards (name, issuer, brand, last4, credit_limit, closing_day, due_day, pay_account_id, color, is_primary, is_demo) VALUES ('Gold','Inter','Visa','1937',400000,25,5,?,'#ea580c',0,1)", itau);

  const rec = (name: string, type: string, amount: number, category: number, acc: number | null, card: number | null, day: number) => {
    const s = dateIn(monthKey(start), day);
    ins("INSERT INTO recurring_transactions (name, type, amount, category_id, account_id, card_id, frequency, start_date, next_date, is_demo) VALUES (?,?,?,?,?,?,'monthly',?,?,1)",
      name, type, amount, category, acc, card, s, s);
  };
  rec('Salário', 'income', 650000, cat('Salário', 'income'), itau, null, 5);
  rec('Aluguel', 'expense', 180000, cat('Moradia'), itau, null, 8);
  rec('Internet fibra', 'expense', 11990, cat('Contas'), nu, null, 15);
  rec('Streaming', 'expense', 5590, cat('Assinaturas'), null, roxo, 12);
  rec('Música', 'expense', 2190, cat('Assinaturas'), null, roxo, 20);
  rec('Academia', 'expense', 9990, cat('Saúde'), nu, null, 10);
  runRecurring(today);

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const tx = (o: Record<string, unknown>) => saveTransaction({ notes: '', ...o }, undefined, { is_demo: 1 });
  const groceries = ['Supermercado Pão de Açúcar', 'Assaí Atacadista', 'Hortifruti', 'Carrefour'];
  const food = ['iFood', 'Padaria', 'Restaurante japonês', 'Almoço trabalho', 'Café'];
  const transport = ['Uber', '99', 'Metrô'];
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const dow = new Date(d + 'T12:00:00').getDay();
    if (dow === 6) tx({ type: 'expense', description: pick(groceries), amount: 18000 + Math.round(rnd() * 25000), date: d, category_id: cat('Mercado'), ...(rnd() < 0.5 ? { card_id: roxo } : { account_id: nu }) });
    if (rnd() < 0.35) tx({ type: 'expense', description: pick(food), amount: 1800 + Math.round(rnd() * 6500), date: d, category_id: cat('Alimentação'), card_id: rnd() < 0.7 ? roxo : inter });
    if (rnd() < 0.25) tx({ type: 'expense', description: pick(transport), amount: 900 + Math.round(rnd() * 3200), date: d, category_id: cat('Transporte'), account_id: rnd() < 0.5 ? nu : cash });
    if (d.endsWith('-18')) tx({ type: 'expense', description: 'Posto Shell', amount: 22000 + Math.round(rnd() * 8000), date: d, category_id: cat('Combustível'), card_id: inter });
    if (d.endsWith('-06')) {
      tx({ type: 'transfer', description: 'Guardar na poupança', amount: 50000, date: d, account_id: itau, to_account_id: poup });
      tx({ type: 'transfer', description: 'Reforço conta Nubank', amount: 300000, date: d, account_id: itau, to_account_id: nu });
      tx({ type: 'transfer', description: 'Saque para a carteira', amount: 30000, date: d, account_id: itau, to_account_id: cash });
    }
    if (d.endsWith('-22') && rnd() < 0.6) tx({ type: 'expense', description: pick(['Cinema', 'Show', 'Bar com amigos']), amount: 6000 + Math.round(rnd() * 12000), date: d, category_id: cat('Lazer'), card_id: roxo });
  }
  const m = (n: number, day: number) => { const d = dateIn(addMonthsKey(monthKey(today), n), day); return d > today ? today : d; };
  tx({ type: 'income', description: 'Projeto freelance — site', amount: 180000, date: m(-2, 14), category_id: cat('Freelance', 'income'), account_id: nu });
  tx({ type: 'income', description: 'Venda de bicicleta usada', amount: 65000, date: m(-1, 9), category_id: cat('Vendas', 'income'), account_id: nu });
  tx({ type: 'expense', description: 'Notebook', amount: 420000, date: m(-3, 11), category_id: cat('Compras'), card_id: roxo, installments: 10 });
  const passagem = tx({ type: 'expense', description: 'Passagem aérea Santiago', amount: 168000, date: m(-1, 20), category_id: cat('Viagens'), card_id: roxo, installments: 6 });
  tx({ type: 'expense', description: 'Tênis de corrida', amount: 59990, date: m(-2, 2), category_id: cat('Compras'), card_id: inter, installments: 3 });
  tx({ type: 'expense', description: 'Consulta dentista', amount: 25000, date: m(-1, 4), category_id: cat('Saúde'), account_id: itau });
  tx({ type: 'expense', description: 'Ração e petiscos', amount: 18990, date: m(0, 1), category_id: cat('Pets'), account_id: nu });
  tx({ type: 'expense', description: 'IPVA (parcela)', amount: 41250, date: m(-2, 20), category_id: cat('Impostos'), account_id: itau });
  const fone = tx({ type: 'expense', description: 'Fone bluetooth', amount: 34990, date: m(-1, 16), category_id: cat('Compras'), card_id: roxo });
  const refundDate = addDays(m(-1, 16), 6);
  tx({ type: 'refund', description: 'Estorno — Fone bluetooth (devolvido)', amount: 34990, date: refundDate > today ? today : refundDate, refund_of: fone });

  const person = (name: string) => ins('INSERT INTO people (name, is_demo) VALUES (?, 1)', name);
  const link = (p: number, t: number, amount: number) => run('INSERT INTO person_links (person_id, transaction_id, amount) VALUES (?,?,?)', p, t, amount);
  const ana = person('Ana Souza'), bruno = person('Bruno Lima'), carla = person('Carla Mendes');
  link(ana, passagem, 84000);
  link(ana, tx({ type: 'income', description: 'Pix recebido — Ana Souza', amount: 14000, date: m(0, 2), category_id: cat('Reembolso', 'income'), account_id: nu }), 14000);
  const jantar = tx({ type: 'expense', description: 'Jantar de aniversário', amount: 36000, date: m(-1, 26), category_id: cat('Alimentação'), card_id: roxo });
  link(bruno, jantar, 12000);
  link(carla, jantar, 12000);
  tx({ type: 'income', description: 'Pix recebido — Bruno Lima', amount: 12000, date: m(0, 3), category_id: cat('Reembolso', 'income'), account_id: nu });

  const data = loadData();
  for (const card of data.cards)
    for (const inv of cardInvoices(card, data, today))
      if (inv.remaining > 0 && inv.due < today)
        tx({ type: 'invoice_payment', description: `Pagamento fatura ${card.issuer} ${card.name}`, amount: inv.remaining, date: addDays(inv.due, -1), card_id: card.id, account_id: card.pay_account_id, invoice_key: inv.key });

  const goal = (name: string, target: number, months: number, color: string, icon: string, desc: string, acc: number | null) =>
    ins('INSERT INTO financial_goals (name, target_amount, start_date, target_date, account_id, description, color, icon, is_demo) VALUES (?,?,?,?,?,?,?,?,1)',
      name, target, start, dateIn(addMonthsKey(monthKey(today), months), 1), acc, desc, color, icon);
  const reserva = goal('Reserva de emergência', 2400000, 14, '#22c55e', 'shield', '6 meses de custo de vida', poup);
  const viagem = goal('Viagem ao Chile', 800000, 6, '#06b6d4', 'plane', 'Hospedagem e passeios', null);
  const moto = goal('Comprar uma moto', 2200000, 20, '#f97316', 'bike', '', null);
  const contrib = (g: number, amount: number, date: string, note = '') => ins('INSERT INTO goal_contributions (goal_id, amount, date, note) VALUES (?,?,?,?)', g, amount, date, note);
  contrib(reserva, 300000, m(-4, 2), 'Saldo inicial');
  for (let i = -4; i <= 0; i++) contrib(reserva, 50000, m(i, 6), 'Aporte mensal');
  contrib(viagem, 120000, m(-2, 10)); contrib(viagem, 80000, m(-1, 10)); contrib(viagem, -20000, m(0, 1), 'Retirada para documentos');
  contrib(moto, 150000, m(-3, 15));

  const cls = (key: string) => get<{ id: number }>('SELECT id FROM investment_classes WHERE key = ?', key)!.id;
  const inst = (name: string) => {
    run('INSERT OR IGNORE INTO investment_institutions (name) VALUES (?)', name);
    return get<{ id: number }>('SELECT id FROM investment_institutions WHERE name = ?', name)!.id;
  };
  const asset = (name: string, ticker: string, cls: number, inst: number, issuer: string, rate: string | null, cdi: number | null, index: string | null, maturity: string | null, liquidity: string, since: string) =>
    ins(`INSERT INTO investments (name, ticker, class_id, institution_id, issuer, rate_type, cdi_pct, index_name, maturity_date, liquidity, start_date, is_demo)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,1)`, name, ticker, cls, inst, issuer, rate, cdi, index, maturity, liquidity, since);
  const move = (a: number, type: string, date: string, amount: number, qty: number | null = null, unit: number | null = null) =>
    ins('INSERT INTO investment_transactions (investment_id, type, date, quantity, unit_price, amount) VALUES (?,?,?,?,?,?)', a, type, date, qty, unit, amount);
  const quote = (a: number, unit: number | null, value: number | null) =>
    ins("INSERT INTO investment_prices (investment_id, date, unit_price, value, source) VALUES (?,?,?,?,'manual')", a, today, unit, value);
  const yieldOf = (a: number, type: string, date: string, gross: number, tax: number, status = 'received') =>
    ins('INSERT INTO investment_income (investment_id, type, date, gross, tax, status) VALUES (?,?,?,?,?,?)', a, type, date, gross, tax, status);
  const xp = inst(DEMO_INSTITUTIONS[1]);

  const cdb = asset('CDB Nubank 102% do CDI', '', cls('cdb'), inst(DEMO_INSTITUTIONS[0]), 'Nu Financeira', 'pos', 102, 'CDI', dateIn(addMonthsKey(monthKey(today), 24), 15), 'Diária', m(-4, 6));
  move(cdb, 'contribution', m(-4, 6), 500000);
  for (let i = -3; i <= 0; i++) move(cdb, 'contribution', m(i, 6), 100000);
  quote(cdb, null, 921500);
  const selic = asset('Tesouro Selic 2029', '', cls('tesouro_selic'), xp, 'Tesouro Nacional', 'pos', null, 'Selic', '2029-03-01', 'D+1', m(-3, 10));
  move(selic, 'buy', m(-3, 10), 810000, 0.5, 1620000);
  quote(selic, 1652000, null);
  const itsa = asset('Itaúsa', 'ITSA4', cls('acao'), xp, '', null, null, null, null, 'D+2', m(-4, 12));
  move(itsa, 'buy', m(-4, 12), 196000, 200, 980);
  move(itsa, 'buy', m(-2, 12), 104000, 100, 1040);
  quote(itsa, 1120, null);
  yieldOf(itsa, 'dividend', m(-1, 1), 4000, 0);
  yieldOf(itsa, 'jcp', m(0, 1), 3000, 450);
  yieldOf(itsa, 'dividend', dateIn(addMonthsKey(monthKey(today), 1), 1), 2500, 0, 'expected');
  const mxrf = asset('Maxi Renda FII', 'MXRF11', cls('fii'), xp, '', null, null, null, null, 'D+2', m(-4, 15));
  move(mxrf, 'buy', m(-4, 15), 303000, 300, 1010);
  quote(mxrf, 1035, null);
  for (let i = -3; i <= 0; i++) yieldOf(mxrf, 'fii', m(i, 15), 3000, 0);
  const btc = asset('Bitcoin', 'BTC', cls('cripto'), inst(DEMO_INSTITUTIONS[2]), '', null, null, null, null, 'Imediata', m(-2, 20));
  move(btc, 'buy', m(-2, 20), 70000, 0.002, 35000000);
  quote(btc, 38000000, null);

  const Y = Number(today.slice(0, 4));
  const inYear = (d: string, fallback: string) => (d.startsWith(`${Y}-`) ? d : fallback);
  const note = 'Exemplo fictício (dados de demonstração).';
  const taxRow = (entity: string, table: string, body: Record<string, unknown>) =>
    run(`UPDATE ${table} SET is_demo = 1 WHERE id = ?`, saveEntity(entity, { year: Y, notes: note, ...body }));
  taxRow('dependents', 'tax_dependents', { name: 'Lia Exemplo', relationship: 'Filha', birth_date: `${Y - 8}-05-14` });
  taxRow('income', 'tax_income', { category: 'salario', description: 'Salários', payer: 'Empresa Exemplo Ltda', gross: 7800000, tax_withheld: 1036800 });
  taxRow('income', 'tax_income', { category: 'servicos', description: 'Projeto freelance — site', payer: 'Cliente Exemplo', gross: 180000 });
  taxRow('income', 'tax_income', { category: 'poupanca', description: 'Rendimentos da poupança — Caixa', payer: 'Caixa', gross: 41250 });
  taxRow('income', 'tax_income', { category: 'rend_fii', description: 'Maxi Renda FII (MXRF11)', payer: DEMO_INSTITUTIONS[1], gross: 12000 });
  taxRow('income', 'tax_income', { category: 'dividendos', description: 'Itaúsa (ITSA4)', payer: DEMO_INSTITUTIONS[1], gross: 4000 });
  taxRow('deductions', 'tax_deductions', { category: 'odonto', description: 'Consulta dentista', provider: 'Clínica Exemplo', beneficiary: 'Titular', amount: 25000, date: inYear(m(-1, 4), `${Y}-01-15`), payment_method: 'Pix' });
  taxRow('deductions', 'tax_deductions', { category: 'plano_saude', description: 'Plano de saúde', provider: 'Operadora Exemplo', beneficiary: 'Titular e dependente', amount: 480000 });
  taxRow('deductions', 'tax_deductions', { category: 'educacao', description: 'Mensalidades escolares', provider: 'Escola Exemplo', beneficiary: 'Lia Exemplo', amount: 1200000 });
  taxRow('deductions', 'tax_deductions', { category: 'prev_oficial', description: 'INSS retido (informe da empresa)', provider: 'Empresa Exemplo Ltda', amount: 990000 });
  taxRow('assets', 'tax_assets', { category: 'conta', code: '06.01', description: 'Conta corrente — Itaú', location: 'Itaú', prev_value: 280000, curr_value: 350000 });
  taxRow('assets', 'tax_assets', { category: 'poupanca', code: '04.01', description: 'Poupança — Caixa', location: 'Caixa', prev_value: 600000, curr_value: 1050000 });
  taxRow('assets', 'tax_assets', { category: 'aplicacao', code: '04.02', description: 'CDB Nubank 102% do CDI. Custo de aquisição.', location: DEMO_INSTITUTIONS[0], acquisition_date: m(-4, 6), acquisition_value: 900000, prev_value: 0, curr_value: 900000, acquisition_form: 'Aplicação' });
  taxRow('assets', 'tax_assets', { category: 'veiculo', code: '02.01', description: 'Automóvel Exemplo 2019, adquirido com financiamento.', acquisition_date: `${Y - 3}-06-10`, acquisition_value: 5500000, prev_value: 5500000, curr_value: 5500000, acquisition_form: 'Compra' });
  taxRow('liabilities', 'tax_liabilities', { category: 'financiamento', creditor: 'Banco Exemplo', description: 'Financiamento do automóvel em 48 parcelas', contract_date: `${Y - 3}-06-10`, original_value: 3000000, prev_balance: 1500000, curr_balance: 750000, payments: 900000 });
  taxRow('gains', 'tax_capital_gains', { category: 'acao', description: 'Venda de 100 ações (exemplo)', acquisition_date: `${Y - 1}-03-15`, sale_date: inYear(m(-2, 8), `${Y}-01-15`), cost: 250000, sale_value: 290000 });

  setSetting('overall_budget', '650000');
  for (const [name, limit] of [['Alimentação', 80000], ['Mercado', 120000], ['Transporte', 50000], ['Lazer', 40000], ['Assinaturas', 15000]] as const)
    run('UPDATE categories SET monthly_limit = ? WHERE name = ? AND kind = ?', limit, name, 'expense');
  setSetting('demo_active', '1');
}

export function clearDemo() {
  return transaction(() => {
    const removed = {
      investments: Number(run('DELETE FROM investments WHERE is_demo = 1').changes),
      people: Number(run('DELETE FROM people WHERE is_demo = 1').changes),
      tax: DEMO_TAX_TABLES.reduce((n, t) => n + Number(run(`DELETE FROM ${t} WHERE is_demo = 1`).changes), 0),
      transactions: Number(run('DELETE FROM transactions WHERE is_demo = 1').changes),
      recurring: Number(run('DELETE FROM recurring_transactions WHERE is_demo = 1').changes),
      goals: Number(run('DELETE FROM financial_goals WHERE is_demo = 1').changes),
      cards: Number(run(`DELETE FROM credit_cards WHERE is_demo = 1
        AND id NOT IN (SELECT card_id FROM transactions WHERE card_id IS NOT NULL)
        AND id NOT IN (SELECT card_id FROM recurring_transactions WHERE card_id IS NOT NULL)`).changes),
      accounts: Number(run(`DELETE FROM accounts WHERE is_demo = 1
        AND id NOT IN (SELECT account_id FROM transactions WHERE account_id IS NOT NULL)
        AND id NOT IN (SELECT account_id FROM recurring_transactions WHERE account_id IS NOT NULL)
        AND id NOT IN (SELECT to_account_id FROM transactions WHERE to_account_id IS NOT NULL)`).changes),
    };
    run(`DELETE FROM investment_institutions WHERE name IN (${DEMO_INSTITUTIONS.map(() => '?').join(',')})
      AND id NOT IN (SELECT institution_id FROM investments WHERE institution_id IS NOT NULL)`, ...DEMO_INSTITUTIONS);
    run('UPDATE accounts SET is_demo = 0'); run('UPDATE credit_cards SET is_demo = 0');
    run('UPDATE categories SET monthly_limit = NULL');
    setSetting('overall_budget', '');
    setSetting('demo_active', '0');
    return removed;
  });
}
