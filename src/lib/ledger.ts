import { useMemo } from 'react';
import {
  accountBalances, cardInvoices, cardUsage, summarize, upcomingOccurrences, addDays, monthKey, monthEnd, todayISO, sumMap,
  type AppData, type Card, type Invoice, type Category, type Account, type Goal,
} from '../../shared/finance.ts';
import { useData } from './api.ts';
import { money, monthLabel, fmtDayMonth } from './format.ts';

export interface CardView { card: Card; used: number; available: number; pct: number; invoices: Invoice[]; current: Invoice; toPay: Invoice[] }
export interface Upcoming { date: string; title: string; amount: number; kind: 'income' | 'expense' | 'invoice'; href: string }
export interface Alert { id: string; level: 'warn' | 'danger' | 'info'; title: string; detail: string; href: string }

export function buildLedger(data: AppData) {
  const today = todayISO();
  const nameOf = (t: { description: string; display_name?: string | null }) => t.display_name || t.description;
  const balances = accountBalances(data, today);
  const totalBalance = sumMap(balances);
  const catById = new Map<number, Category>(data.categories.map((c) => [c.id, c]));
  const accById = new Map<number, Account>(data.accounts.map((a) => [a.id, a]));
  const cardById = new Map<number, Card>(data.cards.map((c) => [c.id, c]));

  const cards: CardView[] = data.cards.map((card) => {
    const invoices = cardInvoices(card, data, today);
    const current = invoices.find((i) => i.status === 'open')!;
    return { card, ...cardUsage(card, data, invoices), invoices, current, toPay: invoices.filter((i) => (i.status === 'closed' || i.status === 'overdue')) };
  });
  const invoicesDue = cards.reduce((s, c) => s + c.current.remaining + c.toPay.reduce((a, i) => a + i.remaining, 0), 0);
  const futureCommitments = cards.reduce((s, c) => s + c.invoices.filter((i) => i.status === 'future').reduce((a, i) => a + i.remaining, 0), 0);
  const availableCredit = cards.reduce((s, c) => s + Math.max(0, c.available), 0);
  const totalLimit = data.cards.reduce((s, c) => s + c.credit_limit, 0);

  const firstInvoice = new Map<number, string>();
  for (const i of data.installments) if (i.number === 1) firstInvoice.set(i.transaction_id, i.invoice_key);

  const goalSaved = new Map<number, number>();
  for (const c of data.contributions) goalSaved.set(c.goal_id, (goalSaved.get(c.goal_id) ?? 0) + c.amount);
  const totalSaved = [...goalSaved.values()].reduce((a, b) => a + b, 0);

  const horizon = addDays(today, 30);
  const upcoming: Upcoming[] = [];
  for (const r of data.recurring) if (r.active)
    for (const d of upcomingOccurrences(r, horizon, 5))
      upcoming.push({ date: d, title: r.name, amount: r.amount, kind: r.type, href: '/recorrencias' });
  for (const c of cards)
    for (const inv of [...c.toPay, c.current])
      if (inv.remaining > 0 && inv.due <= horizon)
        upcoming.push({ date: inv.due, title: `Fatura ${c.card.name} · ${monthLabel(inv.key)}`, amount: inv.remaining, kind: 'invoice', href: `/faturas?cartao=${c.card.id}&mes=${inv.key}` });
  for (const t of data.transactions)
    if (t.date > today && t.date <= horizon && !t.card_id && (t.type === 'expense' || t.type === 'income'))
      upcoming.push({ date: t.date, title: nameOf(t), amount: t.amount, kind: t.type, href: '/transacoes' });
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  const mk = monthKey(today);
  const monthSummary = summarize(data, `${mk}-01`, monthEnd(mk));
  const overallBudget = Number(data.settings.overall_budget || 0);
  const budgetRows = data.categories.filter((c) => c.kind === 'expense' && c.monthly_limit).map((c) => {
    const spent = Math.max(0, monthSummary.byCategory.get(c.id) ?? 0);
    return { category: c, limit: c.monthly_limit!, spent, pct: spent / c.monthly_limit! };
  }).sort((a, b) => b.pct - a.pct);

  const alerts: Alert[] = [];
  const s = data.settings;
  if (s.notify_invoices !== '0') {
    for (const c of cards) {
      for (const inv of c.toPay) {
        if (inv.status === 'overdue') alerts.push({ id: `ov${c.card.id}${inv.key}`, level: 'danger', title: `Fatura ${c.card.name} vencida`, detail: `${money(inv.remaining)} venceu em ${fmtDayMonth(inv.due)}`, href: `/faturas?cartao=${c.card.id}&mes=${inv.key}` });
        else if (inv.due <= addDays(today, 7)) alerts.push({ id: `due${c.card.id}${inv.key}`, level: 'warn', title: `Fatura ${c.card.name} vence em breve`, detail: `${money(inv.remaining)} em ${fmtDayMonth(inv.due)}`, href: `/faturas?cartao=${c.card.id}&mes=${inv.key}` });
      }
      if (c.pct >= 0.9) alerts.push({ id: `lim${c.card.id}`, level: 'warn', title: `Limite do ${c.card.name} quase no fim`, detail: `${Math.round(c.pct * 100)}% utilizado`, href: '/cartoes' });
    }
  }
  if (s.notify_budget !== '0') {
    const level = (p: number) => (p >= 1 ? 'danger' : 'warn') as Alert['level'];
    const word = (p: number) => (p > 1 ? 'ultrapassado' : p >= 1 ? 'atingido (100%)' : p >= 0.9 ? 'em 90%' : 'em 70%');
    if (overallBudget && monthSummary.expense / overallBudget >= 0.7) {
      const p = monthSummary.expense / overallBudget;
      alerts.push({ id: 'budget', level: level(p), title: `Orçamento do mês ${word(p)}`, detail: `${money(monthSummary.expense)} de ${money(overallBudget)}`, href: '/orcamentos' });
    }
    for (const b of budgetRows) if (b.pct >= 0.7)
      alerts.push({ id: `b${b.category.id}`, level: level(b.pct), title: `${b.category.name}: orçamento ${word(b.pct)}`, detail: `${money(b.spent)} de ${money(b.limit)}`, href: '/orcamentos' });
  }
  if (s.notify_backup !== '0') {
    const last = s.last_backup_at;
    if (!last || (Date.now() - new Date(last).getTime()) / 864e5 > 7)
      alerts.push({ id: 'backup', level: 'info', title: last ? 'Backup com mais de 7 dias' : 'Nenhum backup feito ainda', detail: 'Exporte um backup para guardar seus dados com segurança', href: '/configuracoes#backup' });
  }

  return {
    today, nameOf, balances, totalBalance, catById, accById, cardById, cards, invoicesDue, futureCommitments, availableCredit, totalLimit,
    goalSaved, totalSaved, upcoming, firstInvoice, alerts, monthSummary, overallBudget, budgetRows,
    goalsView: data.goals.map((g: Goal) => ({ goal: g, saved: goalSaved.get(g.id) ?? 0 })),
  };
}
export type Ledger = ReturnType<typeof buildLedger>;

export function useLedger() {
  const q = useData();
  const ledger = useMemo(() => (q.data ? buildLedger(q.data) : null), [q.data]);
  return { data: q.data, ledger, isLoading: q.isLoading, error: q.error, refetch: q.refetch };
}
