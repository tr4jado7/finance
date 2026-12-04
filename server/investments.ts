import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { all, get, run, transaction, bad } from './db.ts';
import { isoDate } from './validation.ts';
import { bcbMonthly, yahooIbovMonthly, brapiQuotes, coingeckoQuotes, type Quote, type IndexValue } from './integrations/quotes.ts';
import { getSetting, setSetting } from './db.ts';
import { addMonthsKey, monthKey } from '../shared/finance.ts';
import { isInflow, net, positionAt, type InvTx, type InvIncome, type Investment, type InvTxType } from '../shared/investments.ts';
import { todayISO } from '../shared/finance.ts';

const id = z.number().int().positive();
const optId = id.nullable().default(null);
const cents = z.number().int().min(0).max(1e13);

const assetSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do ativo').max(120),
  ticker: z.string().trim().max(20).default(''),
  class_id: id,
  institution_name: z.string().trim().max(80).default(''),
  issuer: z.string().trim().max(120).default(''),
  rate_type: z.enum(['pos', 'pre', 'hibrido']).nullable().default(null),
  cdi_pct: z.number().min(0).max(1000).nullable().default(null),
  fixed_rate: z.number().min(-100).max(1000).nullable().default(null),
  index_name: z.string().trim().max(40).nullable().default(null),
  maturity_date: isoDate.nullable().default(null),
  liquidity: z.string().trim().max(60).default(''),
  grace_date: isoDate.nullable().default(null),
  start_date: isoDate,
  notes: z.string().max(2000).default(''),
  initial: z.object({ quantity: z.number().positive().nullable().default(null), unit_price: z.number().min(0).nullable().default(null), amount: cents, fees: cents.default(0), account_id: optId }).optional(),
  current: z.object({ unit_price: z.number().min(0).nullable().default(null), value: cents.nullable().default(null) }).optional(),
});

const movementSchema = z.object({
  investment_id: id,
  type: z.enum(['buy', 'sell', 'contribution', 'withdrawal', 'reinvest']),
  date: isoDate,
  quantity: z.number().positive().nullable().default(null),
  unit_price: z.number().min(0).nullable().default(null),
  amount: cents.nullable().default(null),
  fees: cents.default(0),
  account_id: optId,
  notes: z.string().max(1000).default(''),
});

const transferSchema = z.object({
  from_id: id, to_id: id, date: isoDate, amount: cents.refine((v) => v > 0, 'Informe o valor'),
  quantity_out: z.number().positive().nullable().default(null), quantity_in: z.number().positive().nullable().default(null),
  notes: z.string().max(1000).default(''),
});

const incomeSchema = z.object({
  investment_id: id,
  type: z.enum(['dividend', 'fii', 'jcp', 'coupon', 'interest', 'fund', 'other']),
  date: isoDate,
  gross: cents.refine((v) => v > 0, 'Informe o valor bruto'),
  tax: cents.default(0),
  status: z.enum(['expected', 'received']),
  account_id: optId,
  notes: z.string().max(1000).default(''),
});

const pricesSchema = z.object({
  items: z.array(z.object({ investment_id: id, date: isoDate, unit_price: z.number().min(0).nullable().default(null), value: cents.nullable().default(null) })
    .refine((p) => p.unit_price !== null || p.value !== null, 'Informe o preço ou o valor')).min(1).max(500),
});

export const INCOME_LABEL: Record<InvIncome['type'], string> = {
  dividend: 'Dividendos', fii: 'Rendimento FII', jcp: 'JCP', coupon: 'Cupom', interest: 'Juros', fund: 'Rendimento de fundo', other: 'Provento',
};

const getAsset = (assetId: number) => {
  const a = get<Investment>('SELECT * FROM investments WHERE id = ?', assetId);
  if (!a) throw bad('Investimento não encontrado');
  return a;
};
const institutionId = (name: string) => {
  if (!name) return null;
  run('INSERT OR IGNORE INTO investment_institutions (name) VALUES (?)', name);
  return get<{ id: number }>('SELECT id FROM investment_institutions WHERE name = ?', name)!.id;
};
const investmentsIncomeCategory = () =>
  get<{ id: number }>("SELECT id FROM categories WHERE kind = 'income' AND name = 'Investimentos'")?.id ?? null;

const assetData = (assetId: number) => ({
  investment_transactions: all<InvTx>('SELECT * FROM investment_transactions WHERE investment_id = ?', assetId),
  investment_prices: all('SELECT * FROM investment_prices WHERE investment_id = ?', assetId) as never,
  investment_income: [] as InvIncome[],
});

function bankForMovement(m: { type: InvTxType; date: string; amount: number; fees: number; account_id: number | null; notes: string }, asset: Investment, oldBankId: number | null) {
  if (oldBankId) run('DELETE FROM transactions WHERE id = ?', oldBankId);
  if (!m.account_id || m.type === 'reinvest' || m.type === 'transfer_in' || m.type === 'transfer_out') return null;
  const inflow = isInflow(m.type);
  const total = inflow ? m.amount + m.fees : m.amount - m.fees;
  if (total <= 0) return null;
  const label = { buy: 'Compra', contribution: 'Aporte', sell: 'Venda', withdrawal: 'Retirada' }[m.type as 'buy'] ?? 'Movimentação';
  return Number(run(`INSERT INTO transactions (type, description, amount, date, account_id, to_account_id, notes)
      VALUES ('transfer', ?, ?, ?, ?, ?, ?)`,
    `${label} — ${asset.name}`, total, m.date, inflow ? m.account_id : null, inflow ? null : m.account_id, 'Investimentos' + (m.notes ? ` · ${m.notes}` : '')).lastInsertRowid);
}

function saveMovement(raw: unknown, movementId?: number) {
  const m = movementSchema.parse(raw);
  const asset = getAsset(m.investment_id);
  const usesQty = m.type === 'buy' || m.type === 'sell' || (m.type === 'reinvest' && m.quantity !== null);
  if (usesQty && (!m.quantity || m.unit_price === null)) throw bad('Informe quantidade e preço unitário');
  const amount = m.amount ?? (usesQty ? Math.round(m.quantity! * m.unit_price!) : null);
  if (!amount || amount <= 0) throw bad('Informe o valor');
  return transaction(() => {
    const old = movementId ? get<InvTx>('SELECT * FROM investment_transactions WHERE id = ?', movementId) : undefined;
    if (movementId && !old) throw bad('Movimentação não encontrada');
    if (old?.transfer_group) throw bad('Transferências entre investimentos não podem ser editadas; exclua e registre de novo');
    if (!isInflow(m.type)) {
      const d = assetData(asset.id);
      d.investment_transactions = d.investment_transactions.filter((t) => t.id !== movementId);
      const pos = positionAt(asset, d, m.date);
      if (m.type === 'sell' && m.quantity! > pos.qty + 1e-9) throw bad(`Quantidade maior que a posição na data (${pos.qty})`);
      if (m.type === 'withdrawal' && !pos.usesQuantity && amount > pos.value + 1) throw bad('Retirada maior que o valor do investimento na data');
    }
    const bankId = bankForMovement({ ...m, amount }, asset, old?.bank_tx_id ?? null);
    const values = [m.investment_id, m.type, m.date, usesQty ? m.quantity : null, usesQty ? m.unit_price : null, amount, m.fees, m.account_id, bankId, m.notes] as const;
    if (old) {
      run(`UPDATE investment_transactions SET investment_id=?, type=?, date=?, quantity=?, unit_price=?, amount=?, fees=?, account_id=?, bank_tx_id=?, notes=? WHERE id=?`, ...values, old.id);
      return old.id;
    }
    return Number(run(`INSERT INTO investment_transactions (investment_id, type, date, quantity, unit_price, amount, fees, account_id, bank_tx_id, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, ...values).lastInsertRowid);
  });
}

function deleteMovement(movementId: number) {
  transaction(() => {
    const m = get<InvTx>('SELECT * FROM investment_transactions WHERE id = ?', movementId);
    if (!m) throw bad('Movimentação não encontrada');
    const group = m.transfer_group ? all<InvTx>('SELECT * FROM investment_transactions WHERE transfer_group = ?', m.transfer_group) : [m];
    for (const g of group) {
      run('DELETE FROM investment_transactions WHERE id = ?', g.id);
      if (g.bank_tx_id) run('DELETE FROM transactions WHERE id = ?', g.bank_tx_id);
    }
  });
}

function saveIncome(raw: unknown, incomeId?: number) {
  const i = incomeSchema.parse(raw);
  if (i.tax > i.gross) throw bad('Imposto maior que o valor bruto');
  const asset = getAsset(i.investment_id);
  return transaction(() => {
    const old = incomeId ? get<InvIncome>('SELECT * FROM investment_income WHERE id = ?', incomeId) : undefined;
    if (incomeId && !old) throw bad('Rendimento não encontrado');
    if (old?.bank_tx_id) run('DELETE FROM transactions WHERE id = ?', old.bank_tx_id);
    let bankId: number | null = null;
    if (i.status === 'received' && i.account_id && net(i) > 0)
      bankId = Number(run(`INSERT INTO transactions (type, description, amount, date, category_id, account_id, notes) VALUES ('income', ?, ?, ?, ?, ?, ?)`,
        `${INCOME_LABEL[i.type]} — ${asset.name}`, net(i), i.date, investmentsIncomeCategory(), i.account_id, 'Investimentos' + (i.notes ? ` · ${i.notes}` : '')).lastInsertRowid);
    const values = [i.investment_id, i.type, i.date, i.gross, i.tax, i.status, i.status === 'received' ? i.account_id : null, bankId, i.notes] as const;
    if (old) { run('UPDATE investment_income SET investment_id=?, type=?, date=?, gross=?, tax=?, status=?, account_id=?, bank_tx_id=?, notes=? WHERE id=?', ...values, old.id); return old.id; }
    return Number(run('INSERT INTO investment_income (investment_id, type, date, gross, tax, status, account_id, bank_tx_id, notes) VALUES (?,?,?,?,?,?,?,?,?)', ...values).lastInsertRowid);
  });
}

function saveAsset(raw: unknown, assetId?: number) {
  const a = assetSchema.parse(raw);
  const cls = get<{ grp: string }>('SELECT grp FROM investment_classes WHERE id = ?', a.class_id);
  if (!cls) throw bad('Classe inválida');
  return transaction(() => {
    const instId = institutionId(a.institution_name);
    const fields = [a.name, a.ticker.toUpperCase(), a.class_id, instId, a.issuer, a.rate_type, a.cdi_pct, a.fixed_rate, a.index_name, a.maturity_date, a.liquidity, a.grace_date, a.start_date, a.notes] as const;
    if (assetId) {
      getAsset(assetId);
      run(`UPDATE investments SET name=?, ticker=?, class_id=?, institution_id=?, issuer=?, rate_type=?, cdi_pct=?, fixed_rate=?, index_name=?, maturity_date=?, liquidity=?, grace_date=?, start_date=?, notes=? WHERE id=?`, ...fields, assetId);
      return assetId;
    }
    const newId = Number(run(`INSERT INTO investments (name, ticker, class_id, institution_id, issuer, rate_type, cdi_pct, fixed_rate, index_name, maturity_date, liquidity, grace_date, start_date, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...fields).lastInsertRowid);
    if (a.initial && a.initial.amount > 0) {
      const usesQty = a.initial.quantity !== null && a.initial.unit_price !== null;
      saveMovement({ investment_id: newId, type: usesQty ? 'buy' : 'contribution', date: a.start_date, quantity: usesQty ? a.initial.quantity : null,
        unit_price: usesQty ? a.initial.unit_price : null, amount: a.initial.amount, fees: a.initial.fees, account_id: a.initial.account_id, notes: 'Primeira aplicação' });
    }
    if (a.current && (a.current.unit_price !== null || a.current.value !== null))
      run('INSERT INTO investment_prices (investment_id, date, unit_price, value, source) VALUES (?,?,?,?,?)', newId, todayISO(), a.current.unit_price, a.current.value, 'manual');
    return newId;
  });
}

function deleteAsset(assetId: number) {
  transaction(() => {
    getAsset(assetId);
    for (const r of all<{ bank_tx_id: number }>(`SELECT bank_tx_id FROM investment_transactions WHERE investment_id = ? AND bank_tx_id IS NOT NULL
        UNION SELECT bank_tx_id FROM investment_income WHERE investment_id = ? AND bank_tx_id IS NOT NULL`, assetId, assetId))
      run('DELETE FROM transactions WHERE id = ?', r.bank_tx_id);
    const groups = all<{ g: string }>('SELECT DISTINCT transfer_group g FROM investment_transactions WHERE investment_id = ? AND transfer_group IS NOT NULL', assetId);
    for (const { g } of groups) run('DELETE FROM investment_transactions WHERE transfer_group = ?', g);
    run('DELETE FROM investments WHERE id = ?', assetId);
  });
}

export function isInvestmentLinked(bankTxId: number) {
  return !!get(`SELECT 1 FROM investment_transactions WHERE bank_tx_id = ? UNION SELECT 1 FROM investment_income WHERE bank_tx_id = ?`, bankTxId, bankTxId);
}

const num = (v: string) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw bad('Id inválido'); return n; };
export const investmentsRouter = Router();
investmentsRouter.post('/assets', (req, res) => res.status(201).json({ id: saveAsset(req.body) }));
investmentsRouter.put('/assets/:id', (req, res) => res.json({ id: saveAsset({ ...req.body, initial: undefined, current: undefined }, num(req.params.id)) }));
investmentsRouter.delete('/assets/:id', (req, res) => { deleteAsset(num(req.params.id)); res.json({ ok: true }); });
investmentsRouter.post('/movements', (req, res) => res.status(201).json({ id: saveMovement(req.body) }));
investmentsRouter.put('/movements/:id', (req, res) => res.json({ id: saveMovement(req.body, num(req.params.id)) }));
investmentsRouter.delete('/movements/:id', (req, res) => { deleteMovement(num(req.params.id)); res.json({ ok: true }); });
investmentsRouter.post('/transfer', (req, res) => {
  const t = transferSchema.parse(req.body);
  if (t.from_id === t.to_id) throw bad('Escolha investimentos diferentes');
  const from = getAsset(t.from_id); getAsset(t.to_id);
  transaction(() => {
    const pos = positionAt(from, assetData(from.id), t.date);
    if (t.quantity_out && t.quantity_out > pos.qty + 1e-9) throw bad('Quantidade maior que a posição de origem');
    if (!t.quantity_out && t.amount > pos.value + 1) throw bad('Valor maior que o saldo do investimento de origem');
    const group = randomUUID();
    const ins = (inv: number, type: string, qty: number | null) => run(`INSERT INTO investment_transactions (investment_id, type, date, quantity, unit_price, amount, transfer_group, notes)
      VALUES (?,?,?,?,?,?,?,?)`, inv, type, t.date, qty, qty ? t.amount / qty : null, t.amount, group, t.notes);
    ins(t.from_id, 'transfer_out', t.quantity_out);
    ins(t.to_id, 'transfer_in', t.quantity_in);
  });
  res.status(201).json({ ok: true });
});
investmentsRouter.post('/prices', (req, res) => {
  const { items } = pricesSchema.parse(req.body);
  transaction(() => { for (const p of items) { getAsset(p.investment_id); run('INSERT INTO investment_prices (investment_id, date, unit_price, value, source) VALUES (?,?,?,?,?)', p.investment_id, p.date, p.unit_price, p.value, 'manual'); } });
  res.status(201).json({ ok: true, count: items.length });
});
investmentsRouter.delete('/prices/:id', (req, res) => { run('DELETE FROM investment_prices WHERE id = ?', num(req.params.id)); res.json({ ok: true }); });
investmentsRouter.post('/income', (req, res) => res.status(201).json({ id: saveIncome(req.body) }));
investmentsRouter.put('/income/:id', (req, res) => res.json({ id: saveIncome(req.body, num(req.params.id)) }));
investmentsRouter.delete('/income/:id', (req, res) => {
  transaction(() => {
    const i = get<InvIncome>('SELECT * FROM investment_income WHERE id = ?', num(req.params.id));
    if (!i) throw bad('Rendimento não encontrado');
    run('DELETE FROM investment_income WHERE id = ?', i.id);
    if (i.bank_tx_id) run('DELETE FROM transactions WHERE id = ?', i.bank_tx_id);
  });
  res.json({ ok: true });
});
investmentsRouter.post('/events', (req, res) => {
  const e = z.object({ investment_id: optId, date: isoDate, title: z.string().trim().min(1, 'Informe o título').max(120), amount: cents.nullable().default(null) }).parse(req.body);
  res.status(201).json({ id: Number(run('INSERT INTO investment_events (investment_id, date, title, amount) VALUES (?,?,?,?)', e.investment_id, e.date, e.title, e.amount).lastInsertRowid) });
});
investmentsRouter.delete('/events/:id', (req, res) => { run('DELETE FROM investment_events WHERE id = ?', num(req.params.id)); res.json({ ok: true }); });
investmentsRouter.put('/benchmarks', (req, res) => {
  const b = z.object({ code: z.enum(['CDI', 'IPCA', 'IBOV']), month: z.string().regex(/^\d{4}-\d{2}$/), pct: z.number().min(-100).max(1000) }).parse(req.body);
  run(`INSERT INTO investment_benchmarks (code, month, pct, source, updated_at) VALUES (?,?,?, 'manual', datetime('now','localtime'))
       ON CONFLICT(code, month) DO UPDATE SET pct = excluded.pct, source = 'manual', updated_at = excluded.updated_at`, b.code, b.month, b.pct);
  res.json({ ok: true });
});
investmentsRouter.delete('/benchmarks/:code/:month', (req, res) => { run('DELETE FROM investment_benchmarks WHERE code = ? AND month = ?', String(req.params.code), String(req.params.month)); res.json({ ok: true }); });
investmentsRouter.put('/institutions/:id', (req, res) => {
  const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
  run('UPDATE investment_institutions SET name = ? WHERE id = ?', name, num(req.params.id));
  res.json({ ok: true });
});
investmentsRouter.delete('/institutions/:id', (req, res) => { run('DELETE FROM investment_institutions WHERE id = ?', num(req.params.id)); res.json({ ok: true }); });
investmentsRouter.post('/quotes/update', async (_req, res) => res.json(await runQuoteUpdate()));

const B3_CLASSES = new Set(['acao', 'etf', 'fii', 'bdr']);
type PriceLine = { name: string; ticker: string; source: string; price?: number; date?: string; error?: string };
export async function runQuoteUpdate() {
  if (getSetting('quotes_enabled') !== '1') throw bad('Ative as cotações automáticas em Investimentos → Configurações');
  const today = todayISO();
  const withQty = new Set(all<{ id: number }>('SELECT DISTINCT investment_id id FROM investment_transactions WHERE quantity > 0').map((r) => r.id));
  const assets = all<Investment & { ckey: string }>(`SELECT i.*, c.key ckey FROM investments i JOIN investment_classes c ON c.id = i.class_id WHERE i.ticker <> ''`)
    .filter((a) => withQty.has(a.id));
  const b3 = assets.filter((a) => B3_CLASSES.has(a.ckey)), crypto = assets.filter((a) => a.ckey === 'cripto');
  const report = { at: new Date().toISOString(), prices: [] as PriceLine[], indices: {} as Record<string, string>, skipped: assets.filter((a) => !B3_CLASSES.has(a.ckey) && a.ckey !== 'cripto').map((a) => a.name) };

  const uniq = (xs: string[]) => [...new Set(xs)];
  const [bq, cq] = await Promise.all([
    b3.length ? brapiQuotes(uniq(b3.map((a) => a.ticker)), getSetting('brapi_token') || null) : { ok: [], errors: [] },
    crypto.length ? coingeckoQuotes(uniq(crypto.map((a) => a.ticker))) : { ok: [], errors: [] },
  ]);
  const first = get<{ d: string | null }>('SELECT MIN(date) d FROM investment_transactions')!.d;
  const fromMonth = first && monthKey(first) < addMonthsKey(monthKey(today), -12) ? addMonthsKey(monthKey(first), -1) : addMonthsKey(monthKey(today), -13);
  const idx: Record<string, IndexValue[] | Error> = {};
  await Promise.all([
    bcbMonthly('CDI', fromMonth, monthKey(today)).then((v) => { idx.CDI = v; }, (e) => { idx.CDI = e; }),
    bcbMonthly('IPCA', fromMonth, monthKey(today)).then((v) => { idx.IPCA = v; }, (e) => { idx.IPCA = e; }),
    yahooIbovMonthly().then((v) => { idx.IBOV = v.filter((x) => x.month >= fromMonth); }, (e) => { idx.IBOV = e; }),
  ]);

  transaction(() => {
    const save = (list: (Investment & { ckey: string })[], quotes: { ok: Quote[]; errors: { ticker: string; error: string }[] }, source: string) => {
      for (const a of list) {
        const q = quotes.ok.find((x) => x.ticker === a.ticker);
        if (!q) { report.prices.push({ name: a.name, ticker: a.ticker, source, error: quotes.errors.find((e) => e.ticker === a.ticker)?.error ?? 'sem cotação' }); continue; }
        const ex = get<{ id: number }>('SELECT id FROM investment_prices WHERE investment_id = ? AND date = ? AND source = ?', a.id, q.date, source);
        if (ex) run("UPDATE investment_prices SET unit_price = ?, created_at = datetime('now','localtime') WHERE id = ?", q.unitPriceCents, ex.id);
        else run('INSERT INTO investment_prices (investment_id, date, unit_price, value, source) VALUES (?,?,?,NULL,?)', a.id, q.date, q.unitPriceCents, source);
        report.prices.push({ name: a.name, ticker: a.ticker, source, price: q.unitPriceCents, date: q.date });
      }
    };
    save(b3, bq, 'brapi');
    save(crypto, cq, 'coingecko');
    for (const [code, v] of Object.entries(idx)) {
      if (v instanceof Error) { report.indices[code] = `erro: ${v.message}`; continue; }
      const source = code === 'IBOV' ? 'yahoo' : 'bcb';
      for (const r of v) run(`INSERT INTO investment_benchmarks (code, month, pct, source, updated_at) VALUES (?,?,?,?, datetime('now','localtime'))
        ON CONFLICT(code, month) DO UPDATE SET pct = excluded.pct, source = excluded.source, updated_at = excluded.updated_at`, r.code, r.month, r.pct, source);
      report.indices[code] = v.length ? `${v.length} meses (${v[0].month} a ${v[v.length - 1].month})` : 'sem dados no período';
    }
    setSetting('quotes_last_run', report.at);
    setSetting('quotes_last_report', JSON.stringify(report));
  });
  return report;
}

export const investmentTables = ['investment_classes', 'investment_institutions', 'investments', 'investment_transactions', 'investment_prices', 'investment_income', 'investment_events', 'investment_benchmarks'] as const;
