import { Router, type NextFunction, type Request, type Response } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { all, get, run, transaction, bad, getSetting, setSetting } from './db.ts';
import { importInvoice, importTransactions, loadData } from './ledger.ts';
import { PluggyClient, PluggyError, brDate, cents, type PluggyBill, type PluggyTx } from './integrations/pluggy.ts';
import { accountBalances, addDays, addMonthsKey, dateIn, invoiceKeyFor, monthKey, todayISO } from '../shared/finance.ts';

export const pluggyRouter = Router();
let fetchImpl: typeof fetch = (...a) => fetch(...a);
export const setPluggyFetch = (f: typeof fetch) => { fetchImpl = f; };

function client(id = getSetting('pluggy_client_id'), secret = getSetting('pluggy_client_secret')) {
  if (!id || !secret) throw bad('Informe o Client ID e o Client Secret da sua aplicação no Dashboard da Pluggy');
  return new PluggyClient(id, secret, fetchImpl);
}
const ITEM_STATUS: Record<string, string> = { UPDATED: 'active', UPDATING: 'active', LOGIN_ERROR: 'expired', WAITING_USER_INPUT: 'pending', OUTDATED: 'error' };
const PROVIDER = 'meupluggy';

interface PAcc {
  id: string; item_id: string; name: string; type: 'BANK' | 'CREDIT'; subtype: string | null; number: string | null; balance: number | null; credit_limit: number | null;
  local_account_id: number | null; local_card_id: number | null; invest_account_id: number | null; pay_card_id: number | null;
  start_date: string | null; fix_balance: number; last_sync_at: string | null;
}

export function pluggyState() {
  let report = null;
  try { report = JSON.parse(getSetting('pluggy_last_report') ?? 'null'); } catch { }
  return {
    configured: !!(getSetting('pluggy_client_id') && getSetting('pluggy_client_secret')),
    client_id: getSetting('pluggy_client_id') ?? '',
    auto: getSetting('pluggy_auto') === '1',
    last_run: getSetting('pluggy_last_run'),
    last_report: report,
    items: all('SELECT * FROM bank_connections WHERE provider = ? ORDER BY id', PROVIDER),
    accounts: all<PAcc>('SELECT * FROM pluggy_accounts ORDER BY item_id, type, name'),
  };
}

async function refreshItem(c: PluggyClient, itemId: string) {
  const item = await c.item(itemId);
  const status = ITEM_STATUS[item.status] ?? 'error';
  const error = item.error?.code === 'USER_AUTHORIZATION_EXPIRED' ? 'Autorização do Meu Pluggy expirou (vale 1 ano): conecte de novo no Dashboard da Pluggy'
    : item.error?.message ?? (status === 'error' ? `Status ${item.status}` : null);
  const accounts = status === 'expired' ? [] : await c.accounts(itemId);
  transaction(() => {
    const ex = get<{ id: number }>('SELECT id FROM bank_connections WHERE provider = ? AND consent_id = ?', PROVIDER, itemId);
    if (ex) run('UPDATE bank_connections SET institution = ?, status = ?, consent_expires_at = ?, last_error = ? WHERE id = ?', item.connector?.name ?? 'Meu Pluggy', status, item.consentExpiresAt ?? null, error, ex.id);
    else run('INSERT INTO bank_connections (provider, institution, consent_id, status, consent_expires_at, last_error) VALUES (?,?,?,?,?,?)', PROVIDER, item.connector?.name ?? 'Meu Pluggy', itemId, status, item.consentExpiresAt ?? null, error);
    for (const a of accounts)
      run(`INSERT INTO pluggy_accounts (id, item_id, name, type, subtype, number, balance, credit_limit) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, subtype = excluded.subtype, number = excluded.number,
          balance = excluded.balance, credit_limit = excluded.credit_limit, updated_at = datetime('now','localtime')`,
      a.id, itemId, a.marketingName || a.name, a.type, a.subtype ?? null, a.number ?? null, cents(a.balance), a.creditData?.creditLimit != null ? cents(a.creditData.creditLimit) : null);
  });
  return { item, status, error };
}

const CARD_PAYMENT = /pagamento (de |da )?fatura|pagto\.? (de |da )?fatura|pag(amento|to)? (de |do )?cart[aã]o|fatura (do )?cart[aã]o/i;
const INVEST = /\b(aplica[cç][aã]o|resgate)\b/i;
export function bankKind(t: Pick<PluggyTx, 'description' | 'operationType'>): 'normal' | 'card_payment' | 'investment' {
  if (t.operationType === 'RESGATE_APLIC_FINANCEIRA' || (INVEST.test(t.description) && !/rendimento/i.test(t.description))) return 'investment';
  if (CARD_PAYMENT.test(t.description)) return 'card_payment';
  return 'normal';
}
const CARD_CREDIT_PAYMENT = /^(pagamento|pagto|pgto)\b|\bdeb(ito|\.)? ?aut/i;

function keysFor(accountId: string, txs: PluggyTx[]) {
  const occ = new Map<string, number>();
  return txs.map((t) => {
    if (t.providerId) return `p:${accountId}:${t.providerId}`;
    const base = `${brDate(t.date)}|${cents(t.amount)}|${t.description.trim().toLowerCase()}`;
    const n = (occ.get(base) ?? 0) + 1; occ.set(base, n);
    return 'h:' + createHash('sha256').update(`${accountId}|${base}|${n}`).digest('hex').slice(0, 32);
  });
}

type AccReport = { name: string; local: string; imported: number; duplicates: number; refunds: number; ignored: Record<string, number>; balanceApp?: number; balanceBank?: number; error?: string };

export async function syncPluggy() {
  const c = client();
  const report = { at: new Date().toISOString(), items: [] as { institution: string; status: string; error: string | null }[], accounts: [] as AccReport[] };
  const today = todayISO();
  for (const conn of all<{ id: number; consent_id: string }>('SELECT id, consent_id FROM bank_connections WHERE provider = ?', PROVIDER)) {
    let st;
    try { st = await refreshItem(c, conn.consent_id); }
    catch (e) { run('UPDATE bank_connections SET status = ?, last_error = ? WHERE id = ?', 'error', (e as Error).message, conn.id); report.items.push({ institution: conn.consent_id, status: 'error', error: (e as Error).message }); continue; }
    report.items.push({ institution: st.item.connector?.name ?? 'Meu Pluggy', status: st.status, error: st.error });
    if (st.status === 'expired') continue;
    const billsByCard = new Map<number, Bill[]>();
    for (const a of all<PAcc>(`SELECT * FROM pluggy_accounts WHERE item_id = ? AND (local_account_id IS NOT NULL OR local_card_id IS NOT NULL)
        ORDER BY CASE type WHEN 'CREDIT' THEN 0 ELSE 1 END`, conn.consent_id)) {
      const r: AccReport = { name: a.name, local: '', imported: 0, duplicates: 0, refunds: 0, ignored: {} };
      const ignore = (why: string) => { r.ignored[why] = (r.ignored[why] ?? 0) + 1; };
      try {
        const from = a.start_date && a.start_date > addDays(today, -365) ? a.start_date : addDays(today, -365);
        const txs = (await c.transactions(a.id, a.type === 'CREDIT' ? addDays(from, -45) : from)).filter((t) => t.currencyCode === 'BRL' || !t.currencyCode);
        const keys = keysFor(a.id, txs);
        const seen = new Set(all<{ key: string }>('SELECT key FROM pluggy_seen WHERE account_id = ?', a.id).map((s) => s.key));
        const done: string[] = [];
        if (a.type === 'BANK' && a.local_account_id) {
          r.local = get<{ name: string }>('SELECT name FROM accounts WHERE id = ?', a.local_account_id)?.name ?? '';
          if (!a.pay_card_id && (a.pay_card_id = payCardFor(a.item_id, a.local_account_id)))
            run('UPDATE pluggy_accounts SET pay_card_id = ? WHERE id = ?', a.pay_card_id, a.id);
          const rows: Parameters<typeof importTransactions>[0]['rows'] = [];
          txs.forEach((t, i) => {
            const d = brDate(t.date);
            if (seen.has(keys[i]) || d < from) return;
            if (t.status !== 'POSTED' || d > today) { ignore('pendentes ou agendadas (entram quando liquidadas)'); return; }
            const amount = (t.type === 'DEBIT' ? -1 : 1) * Math.abs(cents(t.amount));
            const kind = bankKind(t);
            const row = { date: d, description: t.description.trim() || 'Sem descrição', amount, external_id: `pluggy:${keys[i]}` } as (typeof rows)[number];
            if (kind === 'card_payment' && amount < 0) {
              if (!a.pay_card_id) { ignore('pagamentos de fatura sem cartão definido'); return; }
              row.pay_card_id = a.pay_card_id;
              const key = billForPayment(billsByCard.get(a.pay_card_id), d, -amount);
              if (key) row.invoice_key = key;
            } else if (kind === 'investment') {
              if (!a.invest_account_id) { ignore('aplicações/resgates sem conta de investimento definida'); return; }
              row.transfer_account_id = a.invest_account_id;
            }
            rows.push(row); done.push(keys[i]);
          });
          transaction(() => {
            const res = importTransactions({ account_id: a.local_account_id, card_id: null, rows }, 'pluggy');
            r.imported += res.imported; r.duplicates += res.duplicates;
            markSeen(a.id, done);
            if (a.fix_balance) {
              const app = accountBalances(loadData(), today).get(a.local_account_id!) ?? 0;
              if (a.balance != null) run('UPDATE accounts SET initial_balance = initial_balance + ? WHERE id = ?', a.balance - app, a.local_account_id);
              run('UPDATE pluggy_accounts SET fix_balance = 0 WHERE id = ?', a.id);
            }
          });
          r.balanceApp = accountBalances(loadData(), today).get(a.local_account_id) ?? 0;
          r.balanceBank = a.balance ?? undefined;
        } else if (a.type === 'CREDIT' && a.local_card_id) {
          const card = get<{ name: string; closing_day: number; due_day: number }>('SELECT name, closing_day, due_day FROM credit_cards WHERE id = ?', a.local_card_id);
          if (!card) throw new Error('Cartão do app não encontrado');
          r.local = card.name;
          const billList = await c.bills(a.id);
          billsByCard.set(a.local_card_id, billList.map((b) => ({ key: monthKey(brDate(b.dueDate)), due: brDate(b.dueDate), total: Math.abs(cents(b.totalAmount ?? 0)) })));
          const bills = new Map(billList.map((b) => [b.id, brDate(b.dueDate)]));
          for (const b of billsByCard.get(a.local_card_id)!)
            run(`INSERT INTO credit_card_invoices (card_id, invoice_key, due_date, bank_total) VALUES (?, ?, ?, ?)
              ON CONFLICT(card_id, invoice_key) DO UPDATE SET due_date = excluded.due_date, bank_total = excluded.bank_total WHERE closing_date IS NULL`,
            a.local_card_id, b.key, b.due, b.total);
          const newest = billList.reduce<PluggyBill | null>((m, b) => (!m || b.dueDate > m.dueDate ? b : m), null);
          if (newest) {
            const posted = txs.filter((t) => t.creditCardMetadata?.billId === newest.id).map((t) => brDate(t.date)).sort().at(-1);
            const closing = posted ? Number(addDays(posted, 1).slice(8, 10)) : null;
            run('UPDATE credit_cards SET due_day = ?, closing_day = COALESCE(?, closing_day) WHERE id = ?', Number(brDate(newest.dueDate).slice(8, 10)), closing, a.local_card_id);
          }
          const lastBill = [...bills.values()].map(monthKey).sort().at(-1);
          const openKey = lastBill ? addMonthsKey(lastBill, 1) : null;
          const lastPdfKey = get<{ k: string | null }>('SELECT MAX(invoice_key) k FROM credit_card_invoices WHERE card_id = ? AND closing_date IS NOT NULL', a.local_card_id)?.k ?? null;
          const drop = new Set<number>();
          txs.forEach((t, i) => {
            if (cents(t.amount) >= 0 || !/^pagamento transporte/i.test(t.description.trim())) return;
            const d = brDate(t.date), amt = -cents(t.amount);
            const j = txs.findIndex((u, jj) => !drop.has(jj) && cents(u.amount) === amt && brDate(u.date) <= d && brDate(u.date) >= addDays(d, -5));
            if (j >= 0) { drop.add(i); drop.add(j); }
          });
          const byInvoice = new Map<string, Parameters<typeof importInvoice>[0]['items']>();
          txs.forEach((t, i) => {
            const d = brDate(t.date);
            const inBill = t.creditCardMetadata?.billId ? bills.get(t.creditCardMetadata.billId) : undefined;
            if (seen.has(keys[i]) || (d < from && !(inBill && inBill >= from))) return;
            if (d > today) { ignore('parcelas futuras (o app já as prevê)'); return; }
            if (drop.has(i)) { ignore('tarifas de transporte devolvidas pelo banco (não entram na fatura)'); done.push(keys[i]); return; }
            const amount = cents(t.amount);
            if (!amount) return;
            if (amount < 0 && (t.operationType === 'PAGAMENTO_FATURA' || CARD_CREDIT_PAYMENT.test(t.description.trim()))) {
              ignore('pagamentos da fatura (vêm da conta corrente)'); done.push(keys[i]); return;
            }
            const m = t.creditCardMetadata ?? {};
            let n = m.totalInstallments ?? 1, k = m.installmentNumber ?? 1;
            if (n < 2 || n > 72 || k < 1 || k > n) { n = 1; k = 1; }
            if (t.status === 'PENDING' && k > 1) { ignore('parcelas futuras (o app já as prevê)'); return; }
            const purchase = m.purchaseDate ? brDate(m.purchaseDate) : k > 1 ? dateIn(addMonthsKey(monthKey(d), -(k - 1)), Number(d.slice(8, 10))) : d;
            const billDue = m.billId ? bills.get(m.billId) : undefined;
            const key = billDue ? monthKey(billDue) : openKey ?? invoiceKeyFor(d, card.closing_day, card.due_day);
            if (lastPdfKey && key <= lastPdfKey) { ignore('faturas já importadas dos PDFs'); done.push(keys[i]); return; }
            const list = byInvoice.get(key) ?? [];
            list.push({ date: purchase, description: t.description.trim() || 'Sem descrição', amount: Math.abs(amount), installment: n > 1 ? { number: k, total: n } : null, credit: amount < 0, mcc: m.payeeMCC ?? null });
            byInvoice.set(key, list); done.push(keys[i]);
          });
          const claimed = new Map<number, string>();
          transaction(() => {
            for (const key of [...byInvoice.keys()].sort()) {
              const res = importInvoice({ card_id: a.local_card_id!, invoice_key: key, items: byInvoice.get(key)! }, { source: 'pluggy', claimed });
              r.imported += res.imported; r.duplicates += res.duplicates; r.refunds += res.refunds;
              for (const u of res.unmatched) ignore(`estorno sem compra correspondente (${u})`);
            }
            markSeen(a.id, done);
          });
        }
        run("UPDATE pluggy_accounts SET last_sync_at = datetime('now','localtime') WHERE id = ?", a.id);
      } catch (e) { r.error = (e as Error).message; }
      report.accounts.push(r);
    }
    run("UPDATE bank_connections SET last_sync_at = datetime('now','localtime') WHERE id = ?", conn.id);
  }
  setSetting('pluggy_last_run', report.at);
  setSetting('pluggy_last_report', JSON.stringify(report));
  return report;
}
type Bill = { key: string; due: string; total: number };
export function billForPayment(bills: Bill[] | undefined, date: string, amount: number): string | undefined {
  if (!bills?.length) return undefined;
  const dist = (b: Bill) => Math.abs(new Date(b.due).getTime() - new Date(date).getTime());
  const exact = bills.filter((b) => b.due >= addDays(date, -20) && b.due <= addDays(date, 45) && Math.abs(b.total - amount) <= 1).sort((x, y) => dist(x) - dist(y))[0];
  if (exact) return exact.key;
  return bills.filter((b) => b.due >= addDays(date, -3)).sort((x, y) => x.due.localeCompare(y.due))[0]?.key;
}
const markSeen =(accountId: string, keys: string[]) => { for (const k of keys) run("INSERT OR IGNORE INTO pluggy_seen (key, account_id, result) VALUES (?, ?, 'imported')", k, accountId); };

const wrap = (fn: (req: Request) => Promise<unknown> | unknown) => async (req: Request, res: Response, next: NextFunction) => {
  try { res.json(await fn(req)); } catch (e) { next(e instanceof PluggyError ? bad(e.message) : e); }
};
pluggyRouter.get('/', wrap(() => pluggyState()));

pluggyRouter.put('/credentials', wrap(async (req) => {
  const v = z.object({ client_id: z.string().trim().min(8, 'Client ID inválido').max(200), client_secret: z.string().trim().max(500).optional() }).parse(req.body);
  const secret = v.client_secret || getSetting('pluggy_client_secret');
  if (!secret) throw bad('Informe o Client Secret');
  const c = client(v.client_id, secret);
  await c.auth();
  setSetting('pluggy_client_id', v.client_id);
  setSetting('pluggy_client_secret', secret);
  const discovered = await discoverItems(c);
  return { ...pluggyState(), discovered };
}));
async function discoverItems(c = client()) {
  const items = await c.listItems().catch(() => null);
  if (!items) return null;
  let added = 0;
  for (const it of items) {
    if (get('SELECT 1 FROM bank_connections WHERE provider = ? AND consent_id = ?', PROVIDER, it.id)) continue;
    try { await refreshItem(c, it.id); added++; } catch { }
  }
  return added;
}
pluggyRouter.post('/discover', wrap(async () => { const discovered = await discoverItems(); return { ...pluggyState(), discovered }; }));
pluggyRouter.delete('/credentials', wrap(() => {
  run("DELETE FROM app_settings WHERE key IN ('pluggy_client_id', 'pluggy_client_secret', 'pluggy_auto')");
  return pluggyState();
}));
pluggyRouter.put('/auto', wrap((req) => { setSetting('pluggy_auto', z.object({ auto: z.boolean() }).parse(req.body).auto ? '1' : '0'); return pluggyState(); }));

pluggyRouter.post('/items', wrap(async (req) => {
  const { item_id } = z.object({ item_id: z.string().trim().regex(/^[0-9a-f-]{36}$/i, 'O ID do item é um código como 3fa85f64-5717-4562-b3fc-2c963f66afa6') }).parse(req.body);
  await refreshItem(client(), item_id.toLowerCase());
  return pluggyState();
}));
pluggyRouter.delete('/items/:itemId', wrap((req) => {
  const id = String(req.params.itemId);
  transaction(() => {
    run('DELETE FROM pluggy_seen WHERE account_id IN (SELECT id FROM pluggy_accounts WHERE item_id = ?)', id);
    run('DELETE FROM pluggy_accounts WHERE item_id = ?', id);
    run('DELETE FROM bank_connections WHERE provider = ? AND consent_id = ?', PROVIDER, id);
  });
  return pluggyState();
}));

const optId = z.number().int().positive().nullable().default(null);
pluggyRouter.put('/accounts/:id', wrap((req) => {
  const a = get<PAcc>('SELECT * FROM pluggy_accounts WHERE id = ?', String(req.params.id));
  if (!a) throw bad('Conta não encontrada');
  const v = z.object({
    target: z.union([z.literal('none'), z.literal('new'), z.number().int().positive()]),
    invest_account_id: optId, pay_card_id: optId, start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  }).parse(req.body);
  transaction(() => {
    let local: number | null = typeof v.target === 'number' ? v.target : null;
    let fix = 0;
    if (v.target === 'new') {
      if (a.type === 'BANK') {
        fix = 1;
        local = Number(run('INSERT INTO accounts (name, institution, type, initial_balance, color) VALUES (?,?,?,?,?)',
          a.name, institutionOf(a.item_id), a.subtype === 'SAVINGS_ACCOUNT' ? 'savings' : 'checking', 0, '#22c55e').lastInsertRowid);
      } else {
        local = Number(run('INSERT INTO credit_cards (name, issuer, credit_limit, closing_day, due_day, pay_account_id, color) VALUES (?,?,?,?,?,?,?)',
          a.name, institutionOf(a.item_id), a.credit_limit ?? 0, 3, 10, null, '#7c3aed').lastInsertRowid);
      }
    }
    if (local != null) {
      const ok = a.type === 'BANK' ? get('SELECT 1 FROM accounts WHERE id = ?', local) : get('SELECT 1 FROM credit_cards WHERE id = ?', local);
      if (!ok) throw bad(a.type === 'BANK' ? 'Conta do app não encontrada' : 'Cartão do app não encontrado');
    }
    const start = v.start_date ?? (local != null ? defaultStart(a.type, local) : null);
    run(`UPDATE pluggy_accounts SET local_account_id = ?, local_card_id = ?, invest_account_id = ?, pay_card_id = ?, start_date = ?, fix_balance = ?,
      updated_at = datetime('now','localtime') WHERE id = ?`,
    a.type === 'BANK' ? local : null, a.type === 'CREDIT' ? local : null, a.type === 'BANK' ? v.invest_account_id : null,
    a.type === 'BANK' ? v.pay_card_id ?? payCardFor(a.item_id, local) : null, start, fix, a.id);
  });
  return pluggyState();
}));
pluggyRouter.post('/sync', wrap(() => syncPluggy()));

const institutionOf = (itemId: string) => get<{ institution: string }>('SELECT institution FROM bank_connections WHERE provider = ? AND consent_id = ?', PROVIDER, itemId)?.institution ?? '';
function defaultStart(type: string, local: number) {
  const last = type === 'BANK'
    ? get<{ d: string | null }>('SELECT MAX(date) d FROM transactions WHERE account_id = ? OR to_account_id = ?', local, local)?.d
    : get<{ d: string | null }>('SELECT MAX(date) d FROM transactions WHERE card_id = ?', local)?.d;
  return last && last <= todayISO() ? addDays(last, 1) : addDays(todayISO(), -365);
}
function payCardFor(itemId: string, local: number | null): number | null {
  if (local == null) return null;
  const one = (rows: { id: number }[]) => (rows.length === 1 ? rows[0].id : null);
  return one(all('SELECT id FROM credit_cards WHERE pay_account_id = ?', local))
    ?? one(all("SELECT DISTINCT local_card_id AS id FROM pluggy_accounts WHERE item_id = ? AND type = 'CREDIT' AND local_card_id IS NOT NULL", itemId))
    ?? one(all('SELECT id FROM credit_cards'));
}
