import { addMonthsKey, monthEnd, monthKey } from './finance.ts';

export type InvGroup = 'fixed' | 'variable' | 'other';
export type InvTxType = 'buy' | 'sell' | 'contribution' | 'withdrawal' | 'reinvest' | 'transfer_in' | 'transfer_out';
export type IncomeType = 'dividend' | 'fii' | 'jcp' | 'coupon' | 'interest' | 'fund' | 'other';

export interface InvClass { id: number; key: string; name: string; grp: InvGroup; color: string }
export interface InvInstitution { id: number; name: string }
export interface Investment {
  id: number; name: string; ticker: string; class_id: number; institution_id: number | null;
  issuer: string; rate_type: 'pos' | 'pre' | 'hibrido' | null; cdi_pct: number | null; fixed_rate: number | null; index_name: string | null;
  maturity_date: string | null; liquidity: string; grace_date: string | null; start_date: string; notes: string; is_demo?: number;
}
export interface InvTx {
  id: number; investment_id: number; type: InvTxType; date: string; quantity: number | null; unit_price: number | null;
  amount: number; fees: number; account_id: number | null; bank_tx_id: number | null; transfer_group: string | null; notes: string;
}
export interface InvPrice { id: number; investment_id: number; date: string; unit_price: number | null; value: number | null; source: string; created_at: string }
export interface InvIncome {
  id: number; investment_id: number; type: IncomeType; date: string; gross: number; tax: number;
  status: 'expected' | 'received'; account_id: number | null; bank_tx_id: number | null; notes: string;
}
export interface InvEvent { id: number; investment_id: number | null; date: string; title: string; amount: number | null }
export interface Benchmark { code: 'CDI' | 'IPCA' | 'IBOV'; month: string; pct: number; source: string; updated_at: string }
export interface InvData {
  investments: Investment[]; investment_classes: InvClass[]; investment_institutions: InvInstitution[];
  investment_transactions: InvTx[]; investment_prices: InvPrice[]; investment_income: InvIncome[];
  investment_events: InvEvent[]; investment_benchmarks: Benchmark[];
}

export const INFLOWS = new Set<InvTxType>(['buy', 'contribution', 'reinvest', 'transfer_in']);
export const isInflow = (t: InvTxType) => INFLOWS.has(t);
export const net = (i: Pick<InvIncome, 'gross' | 'tax'>) => i.gross - i.tax;

export interface Position {
  investment: Investment;
  usesQuantity: boolean;
  qty: number;
  cost: number;
  avgPrice: number | null;
  value: number;
  lastPrice: InvPrice | null;
  realized: number;
  contributed: number;
  withdrawn: number;
  income: number;
  result: number;
  returnPct: number | null;
}

export function positionAt(inv: Investment, data: Pick<InvData, 'investment_transactions' | 'investment_prices' | 'investment_income'>, date: string): Position {
  const txs = data.investment_transactions.filter((t) => t.investment_id === inv.id && t.date <= date);
  const prices = data.investment_prices.filter((p) => p.investment_id === inv.id && p.date <= date);
  const usesQuantity = data.investment_transactions.some((t) => t.investment_id === inv.id && (t.quantity ?? 0) > 0);
  const events = [...txs.map((t) => ({ date: t.date, k: 0, id: t.id, t })), ...prices.map((p) => ({ date: p.date, k: 1, id: p.id, p }))]
    .sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k || a.id - b.id);
  let qty = 0, cost = 0, realized = 0, contributed = 0, withdrawn = 0, mark = 0, unit: number | null = null;
  let lastPrice: InvPrice | null = null;
  for (const e of events) {
    if ('p' in e && e.p) {
      if (usesQuantity && e.p.unit_price != null) { unit = e.p.unit_price; lastPrice = e.p; }
      if (!usesQuantity && e.p.value != null) { mark = e.p.value; lastPrice = e.p; }
      continue;
    }
    const t = (e as { t: InvTx }).t;
    if (isInflow(t.type)) {
      qty += t.quantity ?? 0;
      cost += t.amount + t.fees;
      mark += t.amount;
      contributed += t.amount + t.fees;
    } else {
      let frac: number;
      if (usesQuantity) frac = qty > 0 ? Math.min(1, (t.quantity ?? 0) / qty) : 1;
      else frac = mark > 0 ? Math.min(1, t.amount / mark) : 1;
      const removed = Math.round(cost * frac);
      realized += t.amount - t.fees - removed;
      cost -= removed;
      qty = Math.max(0, qty - (t.quantity ?? 0));
      mark = Math.max(0, mark - t.amount);
      withdrawn += t.amount - t.fees;
      if (qty < 1e-9 && usesQuantity) qty = 0;
    }
  }
  const avgPrice = usesQuantity && qty > 0 ? cost / qty : null;
  const value = usesQuantity ? Math.round(qty * (unit ?? avgPrice ?? 0)) : Math.max(0, Math.round(mark));
  const income = data.investment_income.filter((i) => i.investment_id === inv.id && i.status === 'received' && i.date <= date).reduce((s, i) => s + net(i), 0);
  const result = value - cost + realized + income;
  return { investment: inv, usesQuantity, qty, cost, avgPrice, value, lastPrice, realized, contributed, withdrawn, income, result, returnPct: contributed ? result / contributed : null };
}

export const portfolio = (data: InvData, date: string) => data.investments.map((i) => positionAt(i, data, date));
export const portfolioValue = (data: InvData, date: string) => portfolio(data, date).reduce((s, p) => s + p.value, 0);

export function externalFlows(data: Pick<InvData, 'investment_transactions'>) {
  return data.investment_transactions
    .filter((t) => t.type !== 'transfer_in' && t.type !== 'transfer_out')
    .map((t) => ({ date: t.date, amount: isInflow(t.type) ? t.amount + t.fees : -(t.amount - t.fees) }));
}

export interface MonthReturn { key: string; start: number; end: number; flows: number; income: number; pct: number | null }
export function monthlyReturns(data: InvData, today: string): MonthReturn[] {
  const first = data.investment_transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);
  if (!first) return [];
  const flows = externalFlows(data);
  const out: MonthReturn[] = [];
  for (let k = monthKey(first); k <= monthKey(today); k = addMonthsKey(k, 1)) {
    const prevEnd = monthEnd(addMonthsKey(k, -1));
    const end = monthEnd(k) < today ? monthEnd(k) : today;
    const days = Number(end.slice(8, 10));
    const V0 = portfolioValue(data, prevEnd), V1 = portfolioValue(data, end);
    const inMonth = flows.filter((f) => f.date > prevEnd && f.date <= end);
    const CF = inMonth.reduce((s, f) => s + f.amount, 0);
    const weighted = inMonth.reduce((s, f) => s + f.amount * ((days - (Number(f.date.slice(8, 10)) - 1)) / days), 0);
    const income = data.investment_income.filter((i) => i.status === 'received' && i.date > prevEnd && i.date <= end).reduce((s, i) => s + net(i), 0);
    const base = V0 + weighted;
    out.push({ key: k, start: V0, end: V1, flows: CF, income, pct: base > 0 ? (V1 - V0 - CF + income) / base : null });
  }
  return out;
}
export function chain(pcts: (number | null)[]) {
  if (!pcts.length || pcts.some((p) => p === null)) return null;
  return pcts.reduce<number>((acc, p) => acc * (1 + (p as number)), 1) - 1;
}
export function benchmarkReturn(bench: Benchmark[], code: Benchmark['code'], months: string[]) {
  const map = new Map(bench.filter((b) => b.code === code).map((b) => [b.month, b.pct]));
  if (!months.length || months.some((m) => !map.has(m))) return null;
  return months.reduce((acc, m) => acc * (1 + map.get(m)! / 100), 1) - 1;
}

export function xirr(flows: { date: string; amount: number }[]): number | null {
  if (flows.length < 2 || !flows.some((f) => f.amount > 0) || !flows.some((f) => f.amount < 0)) return null;
  const t0 = new Date(flows[0].date + 'T12:00:00').getTime();
  const npv = (r: number) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, (new Date(f.date + 'T12:00:00').getTime() - t0) / (365 * 864e5)), 0);
  let lo = -0.9999, hi = 10;
  let flo = npv(lo);
  if (flo * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2, fm = npv(mid);
    if (Math.abs(fm) < 1e-6) return mid;
    if (flo * fm < 0) hi = mid; else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}
export function investorFlows(data: InvData, today: string) {
  const flows = externalFlows(data).filter((f) => f.date <= today).map((f) => ({ date: f.date, amount: -f.amount }));
  for (const i of data.investment_income) if (i.status === 'received' && i.date <= today) flows.push({ date: i.date, amount: net(i) });
  flows.sort((a, b) => a.date.localeCompare(b.date));
  flows.push({ date: today, amount: portfolioValue(data, today) });
  return flows;
}

export function concentration(values: number[]) {
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0) return { top1: 0, top3: 0, hhi: 0, level: 'baixa' as const };
  const shares = values.map((v) => v / total).sort((a, b) => b - a);
  const hhi = shares.reduce((s, x) => s + x * x, 0);
  return { top1: shares[0], top3: shares.slice(0, 3).reduce((s, x) => s + x, 0), hhi, level: hhi > 0.25 ? 'alta' as const : hhi > 0.15 ? 'moderada' as const : 'baixa' as const };
}
