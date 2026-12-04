import { createHash } from 'node:crypto';
import { all, get, run, transaction, bad } from './db.ts';
import { txSchema, type TxInput } from './validation.ts';
import { isInvestmentLinked } from './investments.ts';
import { loadCategorizer } from './categorize.ts';
import type { Categorizer } from '../shared/categorize.ts';
import { autoName, nameKey } from '../shared/merchant.ts';
import {
  buildInstallments, invoiceKeyFor, nextOccurrenceAfter, addDays, addMonthsKey, cardInvoices, todayISO,
  type Installment, type CardInvoiceDates,
  type AppData, type Card, type Tx, type Recurring,
} from '../shared/finance.ts';

export function loadData(): AppData {
  const settings = Object.fromEntries(
    all<{ key: string; value: string }>("SELECT key, value FROM app_settings WHERE key NOT IN ('password_hash', 'brapi_token', 'pluggy_client_secret', 'openrouter_api_key')").map((r) => [r.key, r.value]),
  );
  settings.openrouter_key_set = get('SELECT 1 FROM app_settings WHERE key = ? AND value <> ?', 'openrouter_api_key', '') ? '1' : '0';
  settings.brapi_token_set = get('SELECT 1 FROM app_settings WHERE key = ? AND value <> ?', 'brapi_token', '') ? '1' : '0';
  return {
    accounts: all('SELECT * FROM accounts ORDER BY name') as never,
    cards: all('SELECT * FROM credit_cards ORDER BY is_primary DESC, name') as never,
    categories: all('SELECT * FROM categories ORDER BY kind, name') as never,
    transactions: all('SELECT * FROM transactions ORDER BY date DESC, id DESC') as never,
    installments: all('SELECT * FROM credit_card_installments ORDER BY invoice_key, id') as never,
    card_invoices: all('SELECT * FROM credit_card_invoices') as never,
    investments: all('SELECT * FROM investments ORDER BY name') as never,
    investment_classes: all('SELECT * FROM investment_classes ORDER BY id') as never,
    investment_institutions: all('SELECT * FROM investment_institutions ORDER BY name') as never,
    investment_transactions: all('SELECT * FROM investment_transactions ORDER BY date DESC, id DESC') as never,
    investment_prices: all('SELECT * FROM investment_prices ORDER BY date, id') as never,
    investment_income: all('SELECT * FROM investment_income ORDER BY date DESC, id DESC') as never,
    investment_events: all('SELECT * FROM investment_events ORDER BY date') as never,
    investment_benchmarks: all('SELECT * FROM investment_benchmarks ORDER BY code, month') as never,
    recurring: all('SELECT * FROM recurring_transactions ORDER BY next_date') as never,
    goals: all('SELECT * FROM financial_goals ORDER BY id') as never,
    contributions: all('SELECT * FROM goal_contributions ORDER BY date DESC, id DESC') as never,
    people: all('SELECT * FROM people ORDER BY name') as never,
    person_links: all('SELECT * FROM person_links ORDER BY id') as never,
    settings,
  };
}

const getTx = (id: number) => get<Tx>('SELECT * FROM transactions WHERE id = ?', id);
const getCard = (id: number) => {
  const c = get<Card>('SELECT * FROM credit_cards WHERE id = ?', id);
  if (!c) throw bad('Cartão não encontrado');
  return c;
};
const refundedTotal = (txId: number, exceptId?: number) =>
  get<{ s: number }>('SELECT COALESCE(SUM(amount),0) AS s FROM transactions WHERE refund_of = ? AND id IS NOT ?', txId, exceptId ?? null)!.s;

function normalize(t: TxInput, id?: number): TxInput {
  const n = { ...t };
  if (n.type !== 'refund') n.refund_of = null;
  if (n.type !== 'invoice_payment') n.invoice_key = null;
  if (n.type !== 'transfer') n.to_account_id = null;
  switch (n.type) {
    case 'income':
      if (!n.account_id) throw bad('Escolha a conta que recebeu o valor');
      n.card_id = null; n.installments = 1;
      break;
    case 'expense':
      if (n.card_id) n.account_id = null;
      else { if (!n.account_id) throw bad('Escolha a conta ou o cartão'); n.installments = 1; }
      break;
    case 'transfer':
      if (!n.account_id || !n.to_account_id) throw bad('Escolha a conta de origem e a de destino');
      if (n.account_id === n.to_account_id) throw bad('Origem e destino devem ser contas diferentes');
      n.card_id = null; n.category_id = null; n.installments = 1;
      break;
    case 'invoice_payment':
      if (!n.card_id || !n.invoice_key) throw bad('Pagamento de fatura precisa de cartão e fatura');
      n.category_id = null; n.installments = 1;
      break;
    case 'refund': {
      const orig = n.refund_of ? getTx(n.refund_of) : undefined;
      if (!orig || orig.type !== 'expense') throw bad('Estorno precisa estar vinculado a uma despesa');
      if (n.amount > orig.amount - refundedTotal(orig.id, id)) throw bad('O estorno não pode ser maior que o valor restante da compra');
      n.card_id = orig.card_id; n.account_id = orig.account_id; n.category_id = orig.category_id; n.installments = 1;
      break;
    }
  }
  return n;
}

interface Extra {
  recurring_id?: number | null; recurring_date?: string | null; external_id?: string | null; is_demo?: number; first_invoice_key?: string | null;
  invoice_keys?: string[] | null; installment_amounts?: (number | null)[] | null;
  category_source?: 'auto' | null;
}

export function saveTransaction(raw: unknown, id?: number, extra: Extra = {}): number {
  const t = normalize(txSchema.parse(raw), id);
  return transaction(() => {
    let firstKey = extra.first_invoice_key ?? null;
    let keys = extra.invoice_keys ?? null;
    let observed = extra.installment_amounts ?? null;
    if (id) {
      const old = getTx(id);
      if (!old) throw bad('Transação não encontrada');
      if (isInvestmentLinked(id)) throw bad('Este lançamento pertence a um investimento. Edite pela aba Investimentos.');
      const sameCard = old.card_id === t.card_id && old.installments === t.installments;
      firstKey = old.card_id === t.card_id ? old.first_invoice_key ?? null : null;
      keys = sameCard && old.invoice_keys ? JSON.parse(old.invoice_keys) : null;
      observed = extra.installment_amounts ?? (sameCard && old.amount === t.amount && old.installment_amounts ? JSON.parse(old.installment_amounts) : null);
      if (old.type !== t.type) throw bad('Não é possível mudar o tipo de uma transação existente');
      const refunds = refundedTotal(id);
      if (refunds > 0 && (old.card_id !== t.card_id || old.account_id !== t.account_id))
        throw bad('Esta compra tem estornos. Exclua-os antes de mudar a forma de pagamento');
      if (refunds > t.amount) throw bad('O valor não pode ser menor que os estornos já registrados');
      const source = old.category_id === t.category_id ? (old.category_source ?? null) : (extra.category_source ?? null);
      const display = raw && typeof raw === 'object' && 'display_name' in raw ? t.display_name : old.display_name ?? null;
      run(`UPDATE transactions SET description=?, amount=?, date=?, category_id=?, account_id=?, to_account_id=?, card_id=?,
           installments=?, invoice_key=?, refund_of=?, notes=?, first_invoice_key=?, invoice_keys=?, installment_amounts=?, category_source=?, display_name=?, updated_at=datetime('now','localtime') WHERE id=?`,
        t.description, t.amount, t.date, t.category_id, t.account_id, t.to_account_id, t.card_id,
        t.installments, t.invoice_key, t.refund_of, t.notes, firstKey, keys ? JSON.stringify(keys) : null, observed ? JSON.stringify(observed) : null, source, display, id);
      if (t.apply_to) {
        const by = t.apply_to;
        const target = nameKey(by === 'description' ? old.description : old.display_name || old.description);
        for (const o of all<{ id: number; type: string; description: string; display_name: string | null }>('SELECT id, type, description, display_name FROM transactions WHERE id <> ?', id)) {
          if (nameKey(by === 'description' ? o.description : o.display_name || o.description) !== target) continue;
          run('UPDATE transactions SET display_name = ? WHERE id = ?', display, o.id);
          if (o.type === t.type && !isInvestmentLinked(o.id)) {
            run('UPDATE transactions SET category_id = ?, category_source = NULL WHERE id = ?', t.category_id, o.id);
            if (o.type === 'expense') run('UPDATE transactions SET category_id = ? WHERE refund_of = ?', t.category_id, o.id);
          }
        }
      }
      if (t.type === 'expense') run('UPDATE transactions SET category_id = ? WHERE refund_of = ?', t.category_id, id);
    } else {
      id = Number(run(`INSERT INTO transactions (type, description, amount, date, category_id, account_id, to_account_id, card_id,
           installments, invoice_key, refund_of, notes, recurring_id, recurring_date, external_id, is_demo, first_invoice_key, invoice_keys, installment_amounts, category_source, display_name)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        t.type, t.description, t.amount, t.date, t.category_id, t.account_id, t.to_account_id, t.card_id,
        t.installments, t.invoice_key, t.refund_of, t.notes,
        extra.recurring_id ?? null, extra.recurring_date ?? null, extra.external_id ?? null, extra.is_demo ?? 0, firstKey,
        keys ? JSON.stringify(keys) : null, observed ? JSON.stringify(observed) : null, extra.category_source ?? null, t.display_name).lastInsertRowid);
    }
    run('DELETE FROM credit_card_installments WHERE transaction_id = ?', id);
    if (t.card_id && t.type === 'expense') {
      for (const p of buildInstallments(t.amount, t.date, t.installments, getCard(t.card_id), firstKey, keys, observed))
        run('INSERT INTO credit_card_installments (transaction_id, card_id, number, total, amount, invoice_key) VALUES (?,?,?,?,?,?)',
          id, t.card_id, p.number, p.total, p.amount, p.invoice_key);
    }
    if (t.card_id && t.type === 'refund') rebuildCardRefunds(t.refund_of!);
    if (t.card_id && t.type === 'expense' && id) rebuildCardRefunds(id);
    return id;
  });
}

function rebuildCardRefunds(purchaseId: number) {
  const purchase = getTx(purchaseId);
  const refunds = all<Tx>('SELECT * FROM transactions WHERE refund_of = ? ORDER BY date, id', purchaseId);
  for (const r of refunds) run('DELETE FROM credit_card_installments WHERE transaction_id = ?', r.id);
  if (!purchase?.card_id) return;
  const card = getCard(purchase.card_id);
  const parcels = all<{ number: number; total: number; amount: number; invoice_key: string }>(
    'SELECT number, total, amount, invoice_key FROM credit_card_installments WHERE transaction_id = ? ORDER BY number DESC', purchaseId);
  const cancelled = new Map<number, number>();
  for (const r of refunds) {
    const key = r.first_invoice_key ?? invoiceKeyFor(r.date, card.closing_day, card.due_day);
    let left = r.amount;
    const rows: [number, number, number, string][] = [];
    for (const p of parcels) {
      if (left <= 0 || p.invoice_key < key) continue;
      const take = Math.min(left, p.amount - (cancelled.get(p.number) ?? 0));
      if (take <= 0) continue;
      cancelled.set(p.number, (cancelled.get(p.number) ?? 0) + take);
      rows.push([p.number, p.total, -take, p.invoice_key]);
      left -= take;
    }
    if (left > 0) rows.push([0, 0, -left, key]);
    for (const [number, total, amount, invoiceKey] of rows)
      run('INSERT INTO credit_card_installments (transaction_id, card_id, number, total, amount, invoice_key) VALUES (?,?,?,?,?,?)',
        r.id, card.id, number, total, amount, invoiceKey);
  }
}

export function deleteTransaction(id: number) {
  const tx = getTx(id);
  if (!tx) throw bad('Transação não encontrada');
  if (isInvestmentLinked(id)) throw bad('Este lançamento pertence a um investimento. Exclua pela aba Investimentos.');
  transaction(() => {
    run('DELETE FROM transactions WHERE id = ?', id);
    if (tx.type === 'refund' && tx.card_id && tx.refund_of) rebuildCardRefunds(tx.refund_of);
  });
}

export function runRecurring(today: string): number {
  let created = 0;
  const due = all<Recurring>('SELECT * FROM recurring_transactions WHERE active = 1 AND next_date <= ?', today);
  for (const r of due) {
    transaction(() => {
      let d = r.next_date;
      while (d <= today && (!r.end_date || d <= r.end_date)) {
        const exists = get('SELECT 1 FROM transactions WHERE recurring_id = ? AND recurring_date = ?', r.id, d);
        if (!exists) {
          saveTransaction({
            type: r.type, description: r.name, amount: r.amount, date: d, category_id: r.category_id,
            account_id: r.card_id ? null : r.account_id, card_id: r.card_id, notes: 'Gerado automaticamente pela recorrência',
          }, undefined, { recurring_id: r.id, recurring_date: d, is_demo: r.is_demo });
          created++;
        }
        d = nextOccurrenceAfter(r, d);
      }
      run('UPDATE recurring_transactions SET next_date = ? WHERE id = ?', d, r.id);
    });
  }
  return created;
}

type InvoiceLine = { date: string; description: string; amount: number; installment: { number: number; total: number } | null; credit?: boolean; mcc?: number | null };
export function importInvoice(input: {
  card_id: number; invoice_key: string; closing_date?: string | null; due_date?: string | null;
  credit_limit?: number | null; used_at_closing?: number | null; items: InvoiceLine[];
}, opts: { source?: string; claimed?: Map<number, string> } = {}) {
  const source = opts.source ?? 'pdf';
  const claimed = opts.claimed ?? new Map<number, string>();
  const sameAs = (type: 'expense' | 'refund', n: number, amount: number, date: string, who: string) => {
    if (source === 'pdf') return false;
    const cands = all<{ id: number }>(`SELECT id FROM transactions WHERE type = ? AND card_id = ? AND ${type === 'expense' ? 'installments = ? AND' : '? > 0 AND'}
        ABS(amount - ?) <= ? AND date BETWEEN ? AND ? AND (external_id IS NULL OR external_id NOT LIKE ?)
        ORDER BY ABS(julianday(date) - julianday(?)), id`, type, card.id, n, amount, n, addDays(date, -2), addDays(date, 2), `${source}:%`, date);
    const hit = cands.find((c) => claimed.get(c.id) === who) ?? cands.find((c) => !claimed.has(c.id));
    if (hit) claimed.set(hit.id, who);
    return !!hit;
  };
  const card = getCard(input.card_id);
  if (input.closing_date || input.due_date || input.credit_limit != null)
    run(`INSERT INTO credit_card_invoices (card_id, invoice_key, closing_date, due_date, credit_limit, used_at_closing) VALUES (?,?,?,?,?,?)
         ON CONFLICT(card_id, invoice_key) DO UPDATE SET closing_date = excluded.closing_date, due_date = excluded.due_date,
           credit_limit = excluded.credit_limit, used_at_closing = excluded.used_at_closing`,
      card.id, input.invoice_key, input.closing_date ?? null, input.due_date ?? null, input.credit_limit ?? null, input.used_at_closing ?? null);
  const category = get<{ id: number }>("SELECT id FROM categories WHERE kind = 'expense' AND name = 'Outros'")?.id ?? null;
  let cz: Categorizer | undefined;
  type Item = InvoiceLine;
  const groups: { base: string; occ: number; items: Item[]; numbers: Set<number> }[] = [];
  for (const item of input.items.filter((i) => !i.credit)) {
    const n = item.installment?.total ?? 1, k = item.installment?.number ?? 1;
    if (k < 1 || k > n || n > 72) throw bad(`Parcela inválida em "${item.description}"`);
    const desc = item.description.toLowerCase().replace(/\s+/g, ' ');
    const base = n > 1 ? `${item.date}|${n}|${desc}` : `${item.date}|${item.amount}|${desc}`;
    const same = groups.filter((g) => g.base === base);
    const g = n > 1 ? same.find((g) => !g.numbers.has(k)) : undefined;
    if (g) { g.items.push(item); g.numbers.add(k); }
    else groups.push({ base, occ: same.length + 1, items: [item], numbers: new Set([k]) });
  }
  const result = { imported: 0, duplicates: 0, refunds: 0, unmatched: [] as string[] };
  transaction(() => {
    importPurchases();
    const seenCredit = new Map<string, number>();
    for (const c of input.items.filter((i) => i.credit)) {
      const n = c.installment?.total ?? 1;
      const base = `${c.date}|${c.amount}|${c.description.toLowerCase().replace(/\s+/g, ' ')}`;
      const occ = (seenCredit.get(base) ?? 0) + 1;
      seenCredit.set(base, occ);
      const external_id = `${source}:c${card.id}:r:` + createHash('sha256').update(`${base}|${occ}`).digest('hex').slice(0, 24);
      if (get('SELECT 1 FROM transactions WHERE external_id = ?', external_id) || sameAs('refund', 1, c.amount, c.date, external_id)) { result.duplicates++; continue; }
      const candidates = all<Tx>(`SELECT * FROM transactions WHERE type = 'expense' AND card_id = ? AND installments = ? AND date <= ?
          AND lower(trim(description)) = lower(trim(?)) ORDER BY date DESC, id DESC`, card.id, n, c.date, c.description);
      const open = candidates.filter((t) => t.amount - refundedTotal(t.id) >= c.amount);
      const purchase = open.find((t) => t.amount - refundedTotal(t.id) === c.amount) ?? open[0];
      if (!purchase) { result.unmatched.push(c.description); continue; }
      saveTransaction({ type: 'refund', description: `Estorno — ${c.description}`, amount: c.amount, date: c.date, refund_of: purchase.id, notes: 'Importado da fatura', display_name: autoDisplay(c.description) },
        undefined, { external_id, first_invoice_key: input.invoice_key });
      result.refunds++;
    }
    settlePreHistory(card);
  });
  return result;

  function importPurchases() {
    for (const g of groups) {
      const item = g.items[0];
      const n = item.installment?.total ?? 1;
      const external_id = `${source}:c${card.id}:` + createHash('sha256').update(`${g.base}|${g.occ}`).digest('hex').slice(0, 24);
      const existing = get<Tx>('SELECT * FROM transactions WHERE external_id = ?', external_id);
      if (existing) { reconcile(existing, g.items); result.duplicates++; continue; }
      const observed = observe(Array(n).fill(null), g.items);
      const total = totalFrom(observed);
      if (sameAs('expense', n, total, item.date, `${g.base}|${g.occ}`)) { result.duplicates++; continue; }
      const manual = get(`SELECT 1 FROM transactions WHERE external_id IS NULL AND type = 'expense' AND card_id = ? AND installments = ?
          AND ABS(amount - ?) <= ? AND date BETWEEN ? AND ?`, card.id, n, total, n, addDays(item.date, -3), addDays(item.date, 3));
      if (manual) { result.duplicates++; continue; }
      const s = (cz ??= loadCategorizer()).suggest(item.description, 'expense', item.mcc);
      saveTransaction({ type: 'expense', description: item.description, amount: total, date: item.date, card_id: card.id, installments: n, category_id: s?.category_id ?? category, notes: 'Importado da fatura', display_name: autoDisplay(item.description) },
        undefined, { external_id, invoice_keys: scheduleKeys(n, g.numbers, null), installment_amounts: n > 1 ? observed : null, category_source: s ? 'auto' : null });
      result.imported++;
    }
  }

  function observe(values: (number | null)[], items: InvoiceLine[]) {
    const out = [...values];
    for (const i of items) out[(i.installment?.number ?? 1) - 1] = i.amount;
    return out;
  }
  function totalFrom(observed: (number | null)[]) {
    const seen = observed.map((v, i) => [i, v] as const).filter(([, v]) => v !== null) as [number, number][];
    const estimate = (seen.find(([i]) => i > 0) ?? seen[0])[1];
    return observed.reduce<number>((s, v) => s + (v ?? estimate), 0);
  }

  function scheduleKeys(n: number, seen: Set<number>, old: string[] | null) {
    const kmin = Math.min(...seen), kmax = Math.max(...seen);
    return Array.from({ length: n }, (_, i) => {
      const j = i + 1;
      if (seen.has(j)) return input.invoice_key;
      const estimate = addMonthsKey(input.invoice_key, j < kmin ? j - kmin : j - kmax);
      if (!old) return estimate;
      return j < kmin ? old[i] : estimate > old[i] ? estimate : old[i];
    });
  }

  function reconcile(tx: Tx, items: InvoiceLine[]) {
    const n = tx.installments;
    if (n <= 1) return;
    const current = all<{ number: number; amount: number; invoice_key: string }>(
      'SELECT number, amount, invoice_key FROM credit_card_installments WHERE transaction_id = ? ORDER BY number', tx.id);
    if (current.length !== n) return;
    const seen = new Set(items.map((i) => i.installment!.number));
    const keys = scheduleKeys(n, seen, current.map((c) => c.invoice_key));
    const before: (number | null)[] = tx.installment_amounts ? JSON.parse(tx.installment_amounts) : Array(n).fill(null);
    const observed = observe(before, items);
    const total = totalFrom(observed);
    const sameAmounts = JSON.stringify(observed) === JSON.stringify(before);
    if (total === tx.amount && sameAmounts && keys.every((k, i) => k === current[i].invoice_key)) return;
    if (refundedTotal(tx.id) > total) return;
    run('UPDATE transactions SET invoice_keys = ? WHERE id = ?', JSON.stringify(keys), tx.id);
    saveTransaction({ type: 'expense', description: tx.description, amount: total, date: tx.date, card_id: tx.card_id, installments: n,
      category_id: tx.category_id, notes: tx.notes }, tx.id, { installment_amounts: observed });
  }
}

export function markInvoicePaid(cardId: number, key: string, paid: boolean) {
  const card = getCard(cardId);
  const inv = cardInvoices(card, cardData(card), todayISO()).find((i) => i.key === key);
  if (!inv) throw bad('Fatura não encontrada');
  if (paid && todayISO() < inv.closing) throw bad('Só é possível marcar como paga uma fatura já fechada');
  run(`INSERT INTO credit_card_invoices (card_id, invoice_key, marked_paid_at) VALUES (?,?,?)
       ON CONFLICT(card_id, invoice_key) DO UPDATE SET marked_paid_at = excluded.marked_paid_at`,
    card.id, key, paid ? new Date().toISOString() : null);
}

function cardData(card: Card) {
  return {
    installments: all<Installment>('SELECT * FROM credit_card_installments WHERE card_id = ?', card.id),
    transactions: all<Tx>("SELECT * FROM transactions WHERE card_id = ? AND type = 'invoice_payment'", card.id),
    card_invoices: all<CardInvoiceDates>('SELECT * FROM credit_card_invoices WHERE card_id = ?', card.id),
  };
}

function invoiceKeyForPayment(card: Card, date: string) {
  const invs = cardInvoices(card, cardData(card), date);
  const open = invs.find((i) => i.unpaidRecorded > 0 && i.start <= date && i.due >= addDays(date, -20));
  if (open) return open.key;
  return invs.find((i) => i.start <= date && date < i.closing)?.key ?? invoiceKeyFor(date, card.closing_day, card.due_day);
}

function settlePreHistory(card: Card) {
  run('DELETE FROM transactions WHERE external_id LIKE ?', `pdf:c${card.id}:settle:%`);
  const first = get<{ k: string | null }>('SELECT MIN(invoice_key) k FROM credit_card_invoices WHERE card_id = ?', card.id)?.k;
  if (!first) return;
  for (const inv of cardInvoices(card, cardData(card), todayISO()))
    if (inv.key < first && inv.unpaidRecorded > 0)
      saveTransaction({ type: 'invoice_payment', description: 'Quitação anterior ao controle', amount: inv.unpaidRecorded, date: inv.due,
        card_id: card.id, account_id: null, invoice_key: inv.key, notes: 'Fatura anterior à 1ª fatura importada; já paga no banco' },
        undefined, { external_id: `pdf:c${card.id}:settle:${inv.key}` });
}

type ImportRow = {
  date: string; description: string; amount: number; transfer_account_id?: number; pay_card_id?: number; external_id?: string;
  invoice_key?: string;
};
const autoDisplay = (description: string) => { const n = autoName(description).slice(0, 120); return n === description.trim() ? null : n; };
export function refreshPipeDisplayNames() {
  const rows = all<{ id: number; description: string }>("SELECT id, description FROM transactions WHERE instr(display_name, '|') > 0 AND instr(description, '|') > 0");
  transaction(() => { for (const r of rows) run('UPDATE transactions SET display_name = ? WHERE id = ?', autoDisplay(r.description), r.id); });
  return rows.length;
}

export function importTransactions(input: { account_id: number | null; card_id: number | null; rows: ImportRow[] }, source = 'csv') {
  const { account_id, card_id, rows } = input;
  if (!account_id === !card_id) throw bad('Escolha uma conta ou um cartão de destino');
  const target = card_id ? `c${card_id}` : `a${account_id}`;
  const otherCat = (kind: string) => get<{ id: number }>("SELECT id FROM categories WHERE kind = ? AND name = 'Outros'", kind)?.id ?? null;
  let cz: Categorizer | undefined;
  const seen = new Map<string, number>();
  const seenOther = new Map<string, number>();
  const result = { imported: 0, duplicates: 0, ignored: 0 };
  transaction(() => {
    for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
      if (row.amount === 0 || (card_id && row.amount < 0)) { result.ignored++; continue; }
      const base = `${row.date}|${row.amount}|${row.description.toLowerCase()}`;
      const occ = (seen.get(base) ?? 0) + 1;
      seen.set(base, occ);
      const external_id = row.external_id ?? `${source}:${target}:` + createHash('sha256').update(`${base}|${occ}`).digest('hex').slice(0, 24);
      if (get('SELECT 1 FROM transactions WHERE external_id = ?', external_id)) { result.duplicates++; continue; }
      const amount = Math.abs(row.amount);
      const near = [amount, addDays(row.date, -3), addDays(row.date, 3)] as const;
      let tx: Record<string, unknown>;
      let manual: unknown;
      if (account_id && row.transfer_account_id) {
        const [from, to] = row.amount < 0 ? [account_id, row.transfer_account_id] : [row.transfer_account_id, account_id];
        tx = { type: 'transfer', account_id: from, to_account_id: to };
        manual = get(`SELECT 1 FROM transactions WHERE external_id IS NULL AND type = 'transfer' AND amount = ? AND date BETWEEN ? AND ?
            AND account_id = ? AND to_account_id = ?`, ...near, from, to);
      } else if (account_id && row.pay_card_id && row.amount < 0) {
        const card = getCard(row.pay_card_id);
        tx = { type: 'invoice_payment', account_id, card_id: card.id, invoice_key: row.invoice_key ?? invoiceKeyForPayment(card, row.date) };
        manual = get(`SELECT 1 FROM transactions WHERE external_id IS NULL AND type = 'invoice_payment' AND amount = ? AND date BETWEEN ? AND ?
            AND card_id = ?`, ...near, card.id);
      } else {
        const type = card_id || row.amount < 0 ? 'expense' : 'income';
        const s = (cz ??= loadCategorizer()).suggest(row.description, type);
        tx = { type, account_id, card_id, category_id: s?.category_id ?? otherCat(type), category_source: s ? 'auto' : null };
        manual = get(`SELECT 1 FROM transactions WHERE external_id IS NULL AND type = ? AND amount = ?
            AND date BETWEEN ? AND ? AND ${card_id ? 'card_id = ?' : 'account_id = ?'}`, type, ...near, card_id ?? account_id);
      }
      if (!manual && source !== 'csv') {
        const k = `${tx.type}|${amount}|${row.date}`;
        const n = (seenOther.get(k) ?? 0) + 1;
        seenOther.set(k, n);
        const acc = (tx.account_id ?? tx.to_account_id) as number | null, card = tx.card_id as number | null;
        const others = get<{ n: number }>(`SELECT COUNT(*) n FROM transactions WHERE external_id IS NOT NULL AND external_id NOT LIKE ? AND type = ? AND amount = ?
            AND date BETWEEN ? AND ? AND ${tx.type === 'transfer' ? '(account_id = ? OR to_account_id = ?)' : card && !acc ? 'card_id = ? AND ? IS NOT NULL' : 'account_id = ? AND ? IS NOT NULL'}`,
        `${source}:%`, tx.type as string, amount, addDays(row.date, -1), addDays(row.date, 1), acc ?? card, acc ?? card)!.n;
        manual = n <= others;
      }
      if (manual) { result.duplicates++; continue; }
      const { category_source, ...txData } = tx as Record<string, unknown> & { category_source?: 'auto' | null };
      saveTransaction({ ...txData, description: row.description, amount, date: row.date, notes: source === 'csv' ? 'Importado' : `Importado (${source})`, display_name: autoDisplay(row.description) }, undefined, { external_id, category_source });
      result.imported++;
    }
  });
  return result;
}
