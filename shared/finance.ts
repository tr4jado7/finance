export type AccountType = 'checking' | 'savings' | 'payment' | 'cash' | 'investment';
export type TxType = 'income' | 'expense' | 'transfer' | 'invoice_payment' | 'refund';
export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly' | 'custom';
export type InvoiceStatus = 'open' | 'future' | 'closed' | 'paid' | 'overdue';

export interface Account {
  id: number; name: string; institution: string; type: AccountType; currency: string;
  initial_balance: number; color: string; is_demo: number; created_at: string; updated_at: string;
}
export interface Card {
  id: number; name: string; issuer: string; brand: string; last4: string | null;
  credit_limit: number; closing_day: number; due_day: number; pay_account_id: number | null;
  color: string; is_primary: number; is_demo: number;
}
export interface Category {
  id: number; name: string; kind: 'income' | 'expense'; icon: string; color: string; monthly_limit: number | null;
}
export interface Tx {
  id: number; type: TxType; description: string; amount: number; date: string;
  category_id: number | null; account_id: number | null; to_account_id: number | null; card_id: number | null;
  installments: number; invoice_key: string | null; refund_of: number | null;
  recurring_id: number | null; recurring_date: string | null; external_id: string | null;
  notes: string; is_demo: number; created_at: string; first_invoice_key?: string | null; invoice_keys?: string | null; installment_amounts?: string | null;
  category_source?: 'auto' | null;
  display_name?: string | null;
}
export interface Installment {
  id: number; transaction_id: number; card_id: number; number: number; total: number; amount: number; invoice_key: string;
}
export interface Recurring {
  id: number; name: string; type: 'income' | 'expense'; amount: number; category_id: number | null;
  account_id: number | null; card_id: number | null; frequency: Frequency; interval_days: number | null;
  start_date: string; next_date: string; end_date: string | null; active: number; is_demo: number;
}
export interface Goal {
  id: number; name: string; target_amount: number; start_date: string; target_date: string | null;
  account_id: number | null; description: string; color: string; icon: string; is_demo: number;
}
export interface Contribution { id: number; goal_id: number; amount: number; date: string; note: string }

export interface CardInvoiceDates {
  card_id: number; invoice_key: string; closing_date: string | null; due_date: string | null;
  bank_total?: number | null;
  credit_limit?: number | null; used_at_closing?: number | null;
  marked_paid_at?: string | null;
}

export interface Person { id: number; name: string; aliases: string; created_at: string; is_demo?: number }
export interface PersonLink { id: number; person_id: number; transaction_id: number; amount: number }

export interface AppData {
  accounts: Account[]; cards: Card[]; categories: Category[]; transactions: Tx[]; installments: Installment[];
  card_invoices?: CardInvoiceDates[];
  people?: Person[]; person_links?: PersonLink[];
  investments?: import('./investments.ts').Investment[];
  investment_classes?: import('./investments.ts').InvClass[];
  investment_institutions?: import('./investments.ts').InvInstitution[];
  investment_transactions?: import('./investments.ts').InvTx[];
  investment_prices?: import('./investments.ts').InvPrice[];
  investment_income?: import('./investments.ts').InvIncome[];
  investment_events?: import('./investments.ts').InvEvent[];
  investment_benchmarks?: import('./investments.ts').Benchmark[];
  recurring: Recurring[]; goals: Goal[]; contributions: Contribution[]; settings: Record<string, string>;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISO(new Date());
export const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
export function addMonthsKey(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
}
export function dateIn(key: string, day: number): string {
  const [y, m] = key.split('-').map(Number);
  return `${key}-${pad(Math.min(day, daysInMonth(y, m)))}`;
}
export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return toISO(d);
}
export const monthKey = (iso: string) => iso.slice(0, 7);
export const monthEnd = (key: string) => { const [y, m] = key.split('-').map(Number); return `${key}-${pad(daysInMonth(y, m))}`; };

export function invoiceKeyFor(date: string, closingDay: number, dueDay: number): string {
  const mk = monthKey(date);
  const closingMonth = date >= dateIn(mk, closingDay) ? addMonthsKey(mk, 1) : mk;
  return dueDay > closingDay ? closingMonth : addMonthsKey(closingMonth, 1);
}
export function invoiceDates(key: string, closingDay: number, dueDay: number) {
  const closingMonth = dueDay > closingDay ? key : addMonthsKey(key, -1);
  return {
    start: dateIn(addMonthsKey(closingMonth, -1), closingDay),
    closing: dateIn(closingMonth, closingDay),
    due: dateIn(key, dueDay),
  };
}
export function splitInstallments(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? total - base * n : 0));
}
export function buildInstallments(amount: number, date: string, n: number, card: Pick<Card, 'closing_day' | 'due_day'>,
  firstKey?: string | null, keys?: (string | null)[] | null, observed?: (number | null)[] | null) {
  const first = firstKey ?? invoiceKeyFor(date, card.closing_day, card.due_day);
  const useKeys = keys?.length === n ? keys : null;
  let values = splitInstallments(amount, n);
  if (observed?.length === n) {
    const fixed = observed.reduce<number>((s, v) => s + (v ?? 0), 0);
    const free = observed.filter((v) => v === null).length;
    if (free ? fixed < amount : fixed === amount) {
      const rest = free ? splitInstallments(amount - fixed, free) : [];
      values = observed.map((v) => v ?? rest.shift()!);
    }
  }
  return values.map((v, i) => ({ number: i + 1, total: n, amount: v, invoice_key: useKeys?.[i] ?? addMonthsKey(first, i) }));
}

export interface Invoice {
  card_id: number; key: string; start: string; closing: string; due: string;
  total: number; paid: number; remaining: number; status: InvoiceStatus;
  carried: number;
  limitAtClosing?: number | null; usedAtClosing?: number | null;
  markedPaid: boolean; unpaidRecorded: number;
  bankSettled?: boolean;
  items: Installment[]; payments: Tx[];
}

export function cardInvoices(card: Card, data: Pick<AppData, 'installments' | 'transactions' | 'card_invoices'>, today: string): Invoice[] {
  const currentKey = invoiceKeyFor(today, card.closing_day, card.due_day);
  const real = new Map((data.card_invoices ?? []).filter((r) => r.card_id === card.id).map((r) => [r.invoice_key, r]));
  const map = new Map<string, Invoice>();
  const get = (key: string) => {
    let inv = map.get(key);
    if (!inv) {
      inv = { card_id: card.id, key, ...invoiceDates(key, card.closing_day, card.due_day), total: 0, paid: 0, remaining: 0, carried: 0, markedPaid: false, unpaidRecorded: 0, status: 'open', items: [], payments: [] };
      map.set(key, inv);
    }
    return inv;
  };
  get(currentKey);
  for (const i of data.installments) if (i.card_id === card.id) { const inv = get(i.invoice_key); inv.items.push(i); inv.total += i.amount; }
  for (const t of data.transactions)
    if (t.type === 'invoice_payment' && t.card_id === card.id && t.invoice_key) { const inv = get(t.invoice_key); inv.payments.push(t); inv.paid += t.amount; }
  const sortWithRealDates = () => {
    const sorted = [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
    for (const [i, inv] of sorted.entries()) {
      const r = real.get(inv.key);
      if (r?.closing_date) inv.closing = r.closing_date;
      if (r?.due_date) inv.due = r.due_date;
      inv.markedPaid = !!r?.marked_paid_at;
      inv.limitAtClosing = r?.credit_limit ?? null;
      inv.usedAtClosing = r?.used_at_closing ?? null;
      const prev = i > 0 ? real.get(sorted[i - 1].key)?.closing_date : null;
      if (prev) inv.start = prev;
    }
    return sorted;
  };
  let sorted = sortWithRealDates();
  for (let k = currentKey, guard = 0; !sorted.some((i) => today < i.closing) && guard < 36; k = addMonthsKey(k, 1), guard++) {
    get(k);
    sorted = sortWithRealDates();
  }
  const openKey = sorted.find((i) => today < i.closing)?.key;
  let carry = 0;
  for (const inv of sorted) {
    const bankTotal = real.get(inv.key)?.bank_total;
    const settled = bankTotal != null && today >= inv.closing && inv.paid > 0 && inv.paid >= bankTotal;
    if (settled) carry = 0;
    inv.bankSettled = settled;
    inv.carried = carry;
    const balance = settled ? 0 : inv.total + carry - inv.paid;
    inv.unpaidRecorded = Math.max(0, balance);
    inv.markedPaid = inv.markedPaid && today >= inv.closing;
    inv.remaining = inv.markedPaid ? 0 : inv.unpaidRecorded;
    carry = Math.min(0, balance);
    if (inv.markedPaid && today >= inv.closing) inv.status = 'paid';
    else if (today < inv.closing) inv.status = inv.key === openKey ? 'open' : 'future';
    else if (inv.remaining === 0) inv.status = 'paid';
    else inv.status = today > inv.due ? 'overdue' : 'closed';
  }
  return sorted;
}

export function cardUsage(card: Card, data: Pick<AppData, 'installments' | 'transactions'>, invoices?: Invoice[]) {
  let used = 0;
  for (const i of data.installments) if (i.card_id === card.id) used += i.amount;
  for (const t of data.transactions) if (t.type === 'invoice_payment' && t.card_id === card.id) used -= t.amount;
  for (const inv of invoices ?? []) {
    if (inv.markedPaid) used -= inv.unpaidRecorded;
    if (inv.bankSettled) used += inv.paid - inv.total;
  }
  used = Math.max(0, used);
  return { used, available: card.credit_limit - used, pct: card.credit_limit > 0 ? used / card.credit_limit : 0 };
}

export function accountEffects(t: Tx): [number, number][] {
  switch (t.type) {
    case 'income': return t.account_id ? [[t.account_id, t.amount]] : [];
    case 'expense': return t.account_id && !t.card_id ? [[t.account_id, -t.amount]] : [];
    case 'refund': return t.account_id && !t.card_id ? [[t.account_id, t.amount]] : [];
    case 'transfer': return [[t.account_id!, -t.amount], [t.to_account_id!, t.amount]];
    case 'invoice_payment': return t.account_id ? [[t.account_id, -t.amount]] : [];
  }
}

export function accountBalances(data: Pick<AppData, 'accounts' | 'transactions'>, asOf: string): Map<number, number> {
  const bal = new Map(data.accounts.map((a) => [a.id, a.initial_balance]));
  for (const t of data.transactions) {
    if (t.date > asOf) continue;
    for (const [id, v] of accountEffects(t)) if (bal.has(id)) bal.set(id, bal.get(id)! + v);
  }
  return bal;
}
export const sumMap = (m: Map<number, number>) => [...m.values()].reduce((a, b) => a + b, 0);

export function cardDebtAt(data: Pick<AppData, 'installments' | 'transactions'>, asOf: string): number {
  const txDate = new Map(data.transactions.map((t) => [t.id, t.date]));
  let debt = 0;
  for (const i of data.installments) if ((txDate.get(i.transaction_id) ?? '9999') <= asOf) debt += i.amount;
  for (const t of data.transactions) if (t.type === 'invoice_payment' && t.date <= asOf) debt -= t.amount;
  return Math.max(0, debt);
}

export interface Summary {
  income: number; expense: number; debit: number; credit: number; net: number;
  byCategory: Map<number | null, number>; incomeByCategory: Map<number | null, number>; count: number;
}
export function othersShare(data: Pick<AppData, 'transactions' | 'person_links'>): Map<number, number> {
  const m = new Map<number, number>();
  if (!data.person_links?.length) return m;
  for (const l of data.person_links) m.set(l.transaction_id, (m.get(l.transaction_id) ?? 0) + l.amount);
  for (const t of data.transactions) if (m.has(t.id)) m.set(t.id, Math.min(m.get(t.id)!, t.amount));
  return m;
}
export const ownAmount = (t: Tx, shares: Map<number, number>) => t.amount - (shares.get(t.id) ?? 0);

export function summarize(data: Pick<AppData, 'transactions' | 'person_links'>, from: string, to: string): Summary {
  const s: Summary = { income: 0, expense: 0, debit: 0, credit: 0, net: 0, byCategory: new Map(), incomeByCategory: new Map(), count: 0 };
  const add = (m: Map<number | null, number>, k: number | null, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const shares = othersShare(data);
  for (const t of data.transactions) {
    if (t.date < from || t.date > to) continue;
    if (t.type === 'income') { const v = ownAmount(t, shares); s.income += v; if (v) add(s.incomeByCategory, t.category_id, v); s.count++; }
    else if (t.type === 'expense' || t.type === 'refund') {
      const v = t.type === 'expense' ? ownAmount(t, shares) : -t.amount;
      s.expense += v;
      if (t.card_id) s.credit += v; else s.debit += v;
      add(s.byCategory, t.category_id, v);
      s.count++;
    }
  }
  s.net = s.income - s.expense;
  return s;
}

export interface MonthPoint { key: string; income: number; expense: number; debit: number; credit: number; net: number; balance: number; debt: number; worth: number }
export function monthlySeries(data: AppData, fromKey: string, toKey: string, today: string): MonthPoint[] {
  const out: MonthPoint[] = [];
  for (let k = fromKey; k <= toKey; k = addMonthsKey(k, 1)) {
    const end = monthEnd(k);
    const asOf = end < today ? end : today;
    const s = summarize(data, `${k}-01`, end);
    const balance = sumMap(accountBalances(data, asOf));
    const debt = cardDebtAt(data, asOf);
    out.push({ key: k, income: s.income, expense: s.expense, debit: s.debit, credit: s.credit, net: s.net, balance, debt, worth: balance - debt });
  }
  return out;
}

type RecurRule = Pick<Recurring, 'start_date' | 'frequency' | 'interval_days'>;
export function occurrence(r: RecurRule, n: number): string {
  const day = Number(r.start_date.slice(8, 10));
  switch (r.frequency) {
    case 'weekly': return addDays(r.start_date, 7 * n);
    case 'biweekly': return addDays(r.start_date, 14 * n);
    case 'custom': return addDays(r.start_date, Math.max(1, r.interval_days ?? 30) * n);
    case 'monthly': return dateIn(addMonthsKey(monthKey(r.start_date), n), day);
    case 'yearly': return dateIn(addMonthsKey(monthKey(r.start_date), 12 * n), day);
  }
}
export function nextOccurrenceAfter(r: RecurRule, date: string): string {
  let n = 0;
  while (occurrence(r, n) <= date) n++;
  return occurrence(r, n);
}
export function upcomingOccurrences(r: Recurring, to: string, max = 60): string[] {
  const out: string[] = [];
  let d = r.next_date;
  while (d <= to && (!r.end_date || d <= r.end_date) && out.length < max) { out.push(d); d = nextOccurrenceAfter(r, d); }
  return out;
}

export function parseMoney(input: string): number | null {
  let s = input.replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
