import { useMemo } from 'react';
import { addDays, addMonthsKey, monthEnd, monthKey, todayISO, type AppData } from '../../shared/finance.ts';
import {
  portfolio, portfolioValue, monthlyReturns, chain, benchmarkReturn, xirr, investorFlows, concentration, externalFlows, net,
  type InvData, type InvTxType, type IncomeType, type Position,
} from '../../shared/investments.ts';
import { useData } from './api.ts';

export const TX_LABEL: Record<InvTxType, string> = {
  buy: 'Compra', sell: 'Venda', contribution: 'Aporte', withdrawal: 'Retirada', reinvest: 'Reinvestimento', transfer_in: 'Transferência (entrada)', transfer_out: 'Transferência (saída)',
};
export const INCOME_LABEL: Record<IncomeType, string> = {
  dividend: 'Dividendos', fii: 'Rendimento de FII', jcp: 'Juros sobre capital próprio', coupon: 'Cupom', interest: 'Juros', fund: 'Rendimento de fundo', other: 'Outros',
};
export const RATE_LABEL = { pos: 'Pós-fixado (% do CDI)', pre: 'Prefixado', hibrido: 'Híbrido (índice + taxa)' } as const;

export function parseDecimal(s: string): number | null {
  let t = s.replace(/[R$\s]/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
export const fmtQty = (q: number) => q.toLocaleString('pt-BR', { maximumFractionDigits: 8 });
export const fmtUnit = (cents: number | null) => cents == null ? '—' : (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: cents < 100 ? 6 : 2 });
export const pctFmt = (v: number | null, digits = 2) => v == null ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(digits).replace('.', ',')}%`;

export type PeriodKey = '7d' | '30d' | '3m' | '6m' | '1y' | 'all' | 'custom';
export const PERIODS: [PeriodKey, string][] = [['7d', '7 dias'], ['30d', '30 dias'], ['3m', '3 meses'], ['6m', '6 meses'], ['1y', '1 ano'], ['all', 'Tudo'], ['custom', 'Personalizado']];
export function periodRange(p: PeriodKey, today: string, first: string | null, custom: { from: string; to: string }) {
  if (p === 'custom') return custom;
  const days = { '7d': 6, '30d': 29, '3m': 91, '6m': 182, '1y': 364 } as Record<string, number>;
  return { from: p === 'all' ? (first ?? today) : addDays(today, -days[p]), to: today };
}
export function samplePoints(from: string, to: string) {
  const span = (new Date(to + 'T12:00:00').getTime() - new Date(from + 'T12:00:00').getTime()) / 864e5;
  const pts: string[] = [];
  if (span <= 31) for (let d = from; d <= to; d = addDays(d, 1)) pts.push(d);
  else if (span <= 190) for (let d = from; d <= to; d = addDays(d, 7)) pts.push(d);
  else { pts.push(from); for (let k = monthKey(from); k <= monthKey(to); k = addMonthsKey(k, 1)) { const e = monthEnd(k); if (e > from && e < to) pts.push(e); } }
  if (pts[pts.length - 1] !== to) pts.push(to);
  return pts;
}

export function invData(d: AppData): InvData {
  return {
    investments: d.investments ?? [], investment_classes: d.investment_classes ?? [], investment_institutions: d.investment_institutions ?? [],
    investment_transactions: d.investment_transactions ?? [], investment_prices: d.investment_prices ?? [], investment_income: d.investment_income ?? [],
    investment_events: d.investment_events ?? [], investment_benchmarks: d.investment_benchmarks ?? [],
  };
}

export interface CalendarEvent { date: string; title: string; amount: number | null; kind: 'maturity' | 'expected' | 'received' | 'manual'; investment_id: number | null; ref?: number }

export function buildInvest(d: AppData) {
  const today = todayISO();
  const data = invData(d);
  const classById = new Map(data.investment_classes.map((c) => [c.id, c]));
  const instById = new Map(data.investment_institutions.map((i) => [i.id, i]));
  const positions: Position[] = portfolio(data, today);
  const open = positions.filter((p) => p.value > 0 || p.qty > 0 || p.cost > 0);
  const sum = (f: (p: Position) => number, list = positions) => list.reduce((s, p) => s + f(p), 0);
  const value = sum((p) => p.value), cost = sum((p) => p.cost), contributed = sum((p) => p.contributed), result = sum((p) => p.result);
  const received = data.investment_income.filter((i) => i.status === 'received' && i.date <= today);
  const incomeTotal = received.reduce((s, i) => s + net(i), 0);
  const dividends = received.filter((i) => i.type === 'dividend' || i.type === 'jcp' || i.type === 'fii').reduce((s, i) => s + net(i), 0);
  const mk = monthKey(today);
  const incomeMonth = received.filter((i) => monthKey(i.date) === mk).reduce((s, i) => s + net(i), 0);
  const incomeYear = received.filter((i) => i.date.slice(0, 4) === today.slice(0, 4)).reduce((s, i) => s + net(i), 0);

  const months = monthlyReturns(data, today);
  const pctOf = (keys: string[]) => chain(months.filter((m) => keys.includes(m.key)).map((m) => m.pct));
  const lastN = (n: number) => months.slice(-n).map((m) => m.key);
  const ytd = months.filter((m) => m.key.startsWith(today.slice(0, 4))).map((m) => m.key);
  const compare = (keys: string[]) => ({
    carteira: keys.length ? pctOf(keys) : null,
    CDI: benchmarkReturn(data.investment_benchmarks, 'CDI', keys), IPCA: benchmarkReturn(data.investment_benchmarks, 'IPCA', keys), IBOV: benchmarkReturn(data.investment_benchmarks, 'IBOV', keys),
  });

  const group = (key: (p: Position) => string, label: (k: string) => string, color: (k: string) => string) => {
    const m = new Map<string, { name: string; color: string; value: number; cost: number; result: number; contributed: number }>();
    for (const p of open) {
      const k = key(p);
      const e = m.get(k) ?? { name: label(k), color: color(k), value: 0, cost: 0, result: 0, contributed: 0 };
      e.value += p.value; e.cost += p.cost; e.result += p.result; e.contributed += p.contributed;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.value - a.value);
  };
  const byClass = group((p) => String(p.investment.class_id), (k) => classById.get(Number(k))?.name ?? '—', (k) => classById.get(Number(k))?.color ?? '#71717a');
  const PALETTE = ['#22c55e', '#38bdf8', '#a78bfa', '#f97316', '#f43f5e', '#eab308', '#14b8a6', '#64748b'];
  const instKeys = [...new Set(open.map((p) => p.investment.institution_id ?? 0))];
  const byInstitution = group((p) => String(p.investment.institution_id ?? 0), (k) => instById.get(Number(k))?.name ?? 'Sem instituição', (k) => PALETTE[instKeys.indexOf(Number(k)) % PALETTE.length]);

  const events: CalendarEvent[] = [];
  for (const p of open) if (p.investment.maturity_date) events.push({ date: p.investment.maturity_date, title: `Vencimento — ${p.investment.name}`, amount: p.value, kind: 'maturity', investment_id: p.investment.id });
  for (const i of data.investment_income) {
    const inv = data.investments.find((x) => x.id === i.investment_id);
    events.push({ date: i.date, title: `${INCOME_LABEL[i.type]} — ${inv?.name ?? ''}`, amount: net(i), kind: i.status === 'expected' ? 'expected' : 'received', investment_id: i.investment_id, ref: i.id });
  }
  for (const e of data.investment_events) events.push({ date: e.date, title: e.title, amount: e.amount, kind: 'manual', investment_id: e.investment_id, ref: e.id });
  events.sort((a, b) => a.date.localeCompare(b.date));
  const firstDate = data.investment_transactions.reduce<string | null>((m, t) => (!m || t.date < m ? t.date : m), null);

  return {
    today, data, positions, open, classById, instById, value, cost, contributed, result, incomeTotal, dividends, incomeMonth, incomeYear,
    totalReturnPct: contributed ? result / contributed : null,
    months, twrAll: chain(months.map((m) => m.pct)), twr12: pctOf(lastN(12)), twrYtd: ytd.length ? pctOf(ytd) : null,
    monthPct: months.length ? months[months.length - 1].pct : null,
    compare12: compare(lastN(12)), compareAll: compare(months.map((m) => m.key)),
    xirr: xirr(investorFlows(data, today)),
    byClass, byInstitution, concentration: concentration(open.map((p) => p.value)), events, firstDate,
    valueAt: (date: string) => portfolioValue(data, date),
    netFlowsUntil: (date: string) => externalFlows(data).filter((f) => f.date <= date).reduce((s, f) => s + f.amount, 0),
  };
}
export type Invest = ReturnType<typeof buildInvest>;

export function useInvest() {
  const q = useData();
  const invest = useMemo(() => (q.data ? buildInvest(q.data) : null), [q.data]);
  return { data: q.data, invest, isLoading: q.isLoading, error: q.error, refetch: q.refetch };
}
