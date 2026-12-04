import { addDays, addMonthsKey, dateIn, monthKey, type Frequency, type Recurring, type Tx } from './finance.ts';

export interface RecurrenceSuggestion {
  key: string;
  name: string; type: 'income' | 'expense'; amount: number; variable: boolean;
  frequency: Exclude<Frequency, 'custom' | 'yearly'>;
  category_id: number | null; account_id: number | null; card_id: number | null;
  start_date: string; next_date: string;
  occurrences: { date: string; amount: number }[];
  confidence: 'alta' | 'média' | 'baixa';
}

export const normalizeDescription = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\d*#./\\_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const groupKey = (s: string) => normalizeDescription(s).replace(/[^a-z]/g, '');

const daysBetween = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 864e5);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const mostCommon = <T,>(xs: T[]) => { const c = new Map<T, number>(); for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0]; };

const RULES: { frequency: RecurrenceSuggestion['frequency']; min: number; max: number; step: number }[] = [
  { frequency: 'weekly', min: 6, max: 8, step: 7 },
  { frequency: 'biweekly', min: 12, max: 16, step: 14 },
  { frequency: 'monthly', min: 25, max: 35, step: 30 },
];

function clusterByAmount(txs: Tx[]) {
  const sorted = [...txs].sort((a, b) => a.amount - b.amount);
  const clusters: Tx[][] = [];
  for (const t of sorted) {
    const last = clusters[clusters.length - 1];
    if (last && t.amount <= last[0].amount * 1.25) last.push(t);
    else clusters.push([t]);
  }
  return clusters;
}

export function detectRecurrences(transactions: Tx[], existing: Recurring[], today: string, dismissed: string[] = [], months = 6): RecurrenceSuggestion[] {
  const from = `${addMonthsKey(monthKey(today), -months)}-01`;
  const pool = transactions.filter((t) => t.type === 'expense'
    && !t.recurring_id && t.installments <= 1 && t.date >= from && t.date <= today);
  const groups = new Map<string, Tx[]>();
  for (const t of pool) {
    const k = `${t.type}|${t.card_id ? 'c' + t.card_id : 'a' + t.account_id}|${groupKey(t.description)}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const candidates: [string, Tx[]][] = [];
  for (const [gk, all] of groups) for (const c of clusterByAmount(all)) candidates.push([gk, c]);

  const out: RecurrenceSuggestion[] = [];
  const used = new Set<number>();
  for (const [gk, cluster] of candidates) {
    {
      const txs = cluster.filter((t) => !used.has(t.id)).sort((a, b) => a.date.localeCompare(b.date));
      if (txs.length < 2) continue;
      const intervals = txs.slice(1).map((t, i) => daysBetween(txs[i].date, t.date));
      const m = median(intervals);
      const rule = RULES.find((r) => m >= r.min && m <= r.max);
      if (!rule) continue;
      let regular: number;
      if (rule.frequency === 'monthly') {
        const ms = txs.map((t) => monthKey(t.date));
        if (new Set(ms).size !== ms.length) continue;
        const [fy, fm] = ms[0].split('-').map(Number), [ly, lm] = ms[ms.length - 1].split('-').map(Number);
        regular = ms.length / ((ly - fy) * 12 + lm - fm + 1);
        if (regular < 0.75) continue;
      } else {
        regular = intervals.filter((d) => d >= rule.min && d <= rule.max).length / intervals.length;
        if (regular < 0.6) continue;
      }
      const last = txs[txs.length - 1];
      if (daysBetween(last.date, today) > rule.step * 1.6) continue;
      const newSub = txs.length === 2;
      if (newSub && (rule.frequency !== 'monthly' || txs[0].amount !== txs[1].amount || txs[0].amount < 1000)) continue;

      const amounts = txs.map((t) => t.amount);
      const amount = median(amounts);
      const variable = Math.max(...amounts) - Math.min(...amounts) > Math.max(100, amount * 0.02);
      const type = last.type as 'income' | 'expense';
      let start = txs[0].date, next: string;
      if (rule.frequency === 'monthly') {
        const day = mostCommon(txs.map((t) => Number(t.date.slice(8, 10))))!;
        start = dateIn(monthKey(txs[0].date), day);
        next = dateIn(monthKey(last.date), day);
        while (next <= today || daysBetween(last.date, next) < 15) next = dateIn(addMonthsKey(monthKey(next), 1), day);
      } else {
        next = addDays(last.date, rule.step);
        while (next <= today) next = addDays(next, rule.step);
      }
      const card_id = last.card_id, account_id = card_id ? null : last.account_id;
      const key = `${gk}|${rule.frequency}|${Math.round(amount / 100)}`;
      for (const t of txs) used.add(t.id);
      if (dismissed.includes(key)) continue;
      const names = new Set(txs.flatMap((t) => [t.description, t.display_name ?? '']).filter(Boolean).map(normalizeDescription));
      const covered = existing.some((r) => r.type === type && r.card_id === card_id && (card_id || r.account_id === account_id)
        && (names.has(normalizeDescription(r.name)) || (Math.abs(r.amount - amount) <= amount * 0.1 && Math.abs(Number(r.next_date.slice(8, 10)) - Number(next.slice(8, 10))) <= 3)));
      if (covered) continue;

      out.push({
        key, name: last.display_name || last.description, type, amount, variable, frequency: rule.frequency,
        category_id: mostCommon(txs.map((t) => t.category_id)) ?? null, account_id, card_id,
        start_date: start, next_date: next, occurrences: txs.map((t) => ({ date: t.date, amount: t.amount })),
        confidence: newSub ? 'baixa' : txs.length >= 4 && regular === 1 && !variable ? 'alta' : 'média',
      });
    }
  }
  const rank = { alta: 0, média: 1, baixa: 2 };
  return out.sort((a, b) => rank[a.confidence] - rank[b.confidence] || b.amount - a.amount);
}
