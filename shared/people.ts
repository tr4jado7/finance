import { monthKey, type AppData, type Person, type Tx } from './finance.ts';
import { displayName, nameKey } from './merchant.ts';

export interface OwedItem { tx: Tx; amount: number; open: number; date: string; due: string; parcel: { number: number; total: number } | null }
export interface PersonView {
  person: Person;
  owed: number; paid: number; balance: number;
  upcoming: number;
  items: OwedItem[];
  upcomingItems: OwedItem[];
  payments: { tx: Tx; amount: number }[];
  oldestOpen: string | null;
}

type PeopleData = Pick<AppData, 'transactions' | 'people' | 'person_links'> & Partial<Pick<AppData, 'installments'>>;

function parcels(tx: Tx, amount: number, data: PeopleData) {
  const inst = tx.card_id ? (data.installments ?? []).filter((i) => i.transaction_id === tx.id).sort((a, b) => a.number - b.number) : [];
  if (!inst.length) return [{ amount, date: tx.date, key: monthKey(tx.date), parcel: null }];
  const shares = inst.map((i) => Math.floor(amount * i.amount / tx.amount));
  shares[0] += amount - shares.reduce((s, v) => s + v, 0);
  return inst.map((i, k) => ({ amount: shares[k], date: k === 0 ? tx.date : `${i.invoice_key}-01`, key: i.invoice_key, parcel: i.total > 1 ? { number: i.number, total: i.total } : null }));
}

export function peopleView(data: PeopleData, today: string): PersonView[] {
  const txById = new Map(data.transactions.map((t) => [t.id, t]));
  const month = monthKey(today);
  return (data.people ?? []).map((person) => {
    const links = (data.person_links ?? []).filter((l) => l.person_id === person.id && txById.has(l.transaction_id))
      .map((l) => ({ tx: txById.get(l.transaction_id)!, amount: l.amount }));
    const payments = links.filter((l) => l.tx.type === 'income').sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.tx.id - a.tx.id);
    const all = links.filter((l) => l.tx.type === 'expense')
      .flatMap((l) => parcels(l.tx, l.amount, data).map((p) => ({ tx: l.tx, ...p })))
      .sort((a, b) => a.date.localeCompare(b.date) || a.tx.id - b.tx.id);
    const due = all.filter((i) => i.key <= month);
    const owed = due.reduce((s, i) => s + i.amount, 0);
    const paid = payments.reduce((s, l) => s + l.amount, 0);
    let left = paid;
    const settle = ({ key, ...i }: (typeof all)[number]) => { const used = Math.min(left, i.amount); left -= used; return { ...i, due: key, open: i.amount - used }; };
    const items = due.map(settle);
    const upcomingItems = all.filter((i) => i.key > month).map(settle);
    const upcoming = upcomingItems.reduce((s, i) => s + i.open, 0);
    return { person, owed, paid, balance: owed - paid, upcoming, items, upcomingItems, payments, oldestOpen: items.find((i) => i.open > 0)?.date ?? null };
  });
}

const words = (s: string) => nameKey(s).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
export function matchesPerson(description: string, person: Pick<Person, 'name' | 'aliases'>): boolean {
  const have = new Set(words(displayName(description)));
  return [person.name, ...person.aliases.split('\n')].some((n) => { const w = words(n); return w.length > 0 && w.every((x) => have.has(x)); });
}

export interface RepaymentSuggestion { tx: Tx; person: Person; amount: number }
export function repaymentSuggestions(data: PeopleData, views: PersonView[]): RepaymentSuggestion[] {
  const linked = new Map<number, number>();
  for (const l of data.person_links ?? []) linked.set(l.transaction_id, (linked.get(l.transaction_id) ?? 0) + l.amount);
  const out: RepaymentSuggestion[] = [];
  for (const v of views) {
    if (v.balance <= 0 || !v.oldestOpen) continue;
    let left = v.balance;
    for (const t of [...data.transactions].sort((a, b) => a.date.localeCompare(b.date))) {
      if (left <= 0) break;
      if (t.type !== 'income' || t.date < v.oldestOpen || !matchesPerson(t.description, v.person)) continue;
      const free = t.amount - (linked.get(t.id) ?? 0);
      if (free <= 0) continue;
      const amount = Math.min(free, left);
      out.push({ tx: t, person: v.person, amount });
      left -= amount;
    }
  }
  return out;
}

export function chargeText(v: PersonView, money: (c: number) => string, date: (d: string) => string, name: (t: Tx) => string): string {
  const open = v.items.filter((i) => i.open > 0);
  const lines = open.map((i) => `• ${date(i.tx.date)} — ${name(i.tx)}${i.parcel ? ` (parcela ${i.parcel.number}/${i.parcel.total})` : ''}: ${money(i.open)}${i.open < i.amount ? ` (restante de ${money(i.amount)})` : ''}`);
  return [`Oi, ${v.person.name.split(' ')[0]}! Segue o que ficou em aberto:`, ...lines, `Total: ${money(v.balance)}`].join('\n');
}
