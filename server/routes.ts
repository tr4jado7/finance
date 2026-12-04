import { Router } from 'express';
import type { z } from 'zod';
import { all, get, run, transaction, setSetting, bad, snapshot, HttpError } from './db.ts';
import { loadData, saveTransaction, deleteTransaction, runRecurring, importTransactions, importInvoice, markInvoicePaid } from './ledger.ts';
import { parseInvoicePdfText } from '../shared/invoicePdf.ts';
import { investmentsRouter } from './investments.ts';
import { taxRouter } from './tax.ts';
import { pluggyRouter } from './pluggy.ts';
import { assistantRouter, parseInvoiceWithAi } from './assistant.ts';
import { categorizeRouter } from './categorize.ts';
import { clearDemo } from './seed.ts';
import { exportBackup, restoreBackup, resetUserData } from './backup.ts';
import { providers } from './integrations/provider.ts';
import {
  accountSchema, cardSchema, categorySchema, personSchema, personLinksSchema, recurringSchema, goalSchema, contributionSchema, importSchema, settingsSchema, invoiceImportSchema,
} from './validation.ts';
import { nextOccurrenceAfter, addDays, todayISO, type Recurring } from '../shared/finance.ts';

export const api = Router();
const idParam = (v: string) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw bad('Id inválido'); return n; };
type Row = Record<string, string | number | null>;

function crud<S extends z.ZodType>(path: string, table: string, schema: S, prepare: (row: Row, id?: number) => Row = (r) => r) {
  api.post(`/${path}`, (req, res) => {
    const row = prepare(schema.parse(req.body) as Row);
    const keys = Object.keys(row);
    const id = transaction(() => Number(run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...keys.map((k) => row[k])).lastInsertRowid));
    res.status(201).json({ id });
  });
  api.put(`/${path}/:id`, (req, res) => {
    const id = idParam(req.params.id);
    const row = prepare(schema.parse(req.body) as Row, id);
    const keys = Object.keys(row);
    const changed = transaction(() => run(`UPDATE ${table} SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id=?`, ...keys.map((k) => row[k]), id).changes);
    if (!changed) throw bad('Registro não encontrado');
    res.json({ id });
  });
  api.delete(`/${path}/:id`, (req, res) => {
    if (!run(`DELETE FROM ${table} WHERE id = ?`, idParam(req.params.id)).changes) throw bad('Registro não encontrado');
    res.json({ ok: true });
  });
}

api.get('/data', (_req, res) => {
  runRecurring(todayISO());
  res.json(loadData());
});

function deleteWithTransactions(table: 'accounts' | 'credit_cards', id: number) {
  if (!get(`SELECT 1 FROM ${table} WHERE id = ?`, id)) throw bad('Registro não encontrado');
  const backup = snapshot(table === 'accounts' ? 'antes-excluir-conta' : 'antes-excluir-cartao');
  return transaction(() => {
    const where = table === 'accounts' ? 'account_id = ?1 OR to_account_id = ?1' : 'card_id = ?1';
    const removed = Number(run(`DELETE FROM transactions WHERE ${where}`, id).changes);
    run(`DELETE FROM ${table} WHERE id = ?`, id);
    return { ok: true, transactions: removed, backup };
  });
}
api.delete('/accounts/:id', (req, res) => res.json(deleteWithTransactions('accounts', idParam(req.params.id))));
api.delete('/cards/:id', (req, res) => res.json(deleteWithTransactions('credit_cards', idParam(req.params.id))));

crud('accounts', 'accounts', accountSchema, (r, id) => (id ? { ...r, updated_at: new Date().toISOString().slice(0, 19).replace('T', ' ') } : r));
crud('categories', 'categories', categorySchema);
crud('goals', 'financial_goals', goalSchema);
crud('cards', 'credit_cards', cardSchema, (r, id) => {
  if (r.is_primary) run('UPDATE credit_cards SET is_primary = 0 WHERE id IS NOT ?', id ?? null);
  return r;
});
crud('recurring', 'recurring_transactions', recurringSchema, (r) => {
  if (!r.account_id === !r.card_id) throw bad('Escolha uma conta ou um cartão');
  if (r.frequency === 'custom' && !r.interval_days) throw bad('Informe o intervalo em dias');
  if (r.end_date && r.end_date < (r.start_date as string)) throw bad('A data final deve ser depois da inicial');
  if (!r.next_date) r.next_date = (r.start_date as string) >= todayISO() ? r.start_date : nextOccurrenceAfter(r as unknown as Recurring, addDays(todayISO(), -1));
  return r;
});

crud('people', 'people', personSchema);
api.put('/transactions/:id/people', (req, res) => {
  const id = idParam(req.params.id);
  const { items } = personLinksSchema.parse(req.body);
  const tx = get<{ type: string; amount: number }>('SELECT type, amount FROM transactions WHERE id = ?', id);
  if (!tx) throw bad('Transação não encontrada');
  if (items.length && tx.type !== 'expense' && tx.type !== 'income') throw bad('Só despesas e receitas podem ter pessoas vinculadas');
  if (new Set(items.map((i) => i.person_id)).size !== items.length) throw bad('A mesma pessoa aparece duas vezes');
  const limit = tx.amount - (tx.type === 'expense' ? get<{ s: number }>('SELECT COALESCE(SUM(amount), 0) s FROM transactions WHERE refund_of = ?', id)!.s : 0);
  if (items.reduce((s, i) => s + i.amount, 0) > limit) throw bad('A soma das pessoas passa do valor da transação');
  transaction(() => {
    run('DELETE FROM person_links WHERE transaction_id = ?', id);
    for (const i of items) run('INSERT INTO person_links (person_id, transaction_id, amount) VALUES (?, ?, ?)', i.person_id, id, i.amount);
  });
  res.json({ ok: true });
});

api.post('/transactions', (req, res) => res.status(201).json({ id: saveTransaction(req.body) }));
api.put('/transactions/:id', (req, res) => res.json({ id: saveTransaction(req.body, idParam(req.params.id)) }));
api.delete('/transactions/:id', (req, res) => { deleteTransaction(idParam(req.params.id)); res.json({ ok: true }); });
api.post('/import', (req, res) => res.json(importTransactions(importSchema.parse(req.body))));

api.post('/invoice-pdf', async (req, res) => {
  const raw = Buffer.from(String(req.body?.data ?? ''), 'base64');
  const start = raw.indexOf('%PDF-');
  if (start < 0) throw bad('O arquivo não é um PDF válido');
  const { extractText, getDocumentProxy } = await import('unpdf');
  let text: string;
  try { text = (await extractText(await getDocumentProxy(new Uint8Array(raw.subarray(start))), { mergePages: true })).text; }
  catch { throw bad('Não foi possível ler o PDF (protegido por senha ou corrompido?)'); }
  if (req.body?.ai === true) {
    if (text.replace(/\s/g, '').length < 50) throw bad('Este PDF não tem texto (é uma imagem escaneada); a IA não consegue lê-lo.');
    return res.json(await parseInvoiceWithAi(text));
  }
  try { res.json(parseInvoicePdfText(text)); }
  catch (e) { throw /não reconhecido/.test((e as Error).message) ? new HttpError(422, (e as Error).message) : e; }
});
api.use('/inv', investmentsRouter);
api.use('/tax', taxRouter);
api.use('/pluggy', pluggyRouter);
api.use('/assistant', assistantRouter);
api.use('/categorize', categorizeRouter);
api.post('/import-invoice', (req, res) => res.json(importInvoice(invoiceImportSchema.parse(req.body))));
api.put('/cards/:id/invoices/:key/paid', (req, res) => {
  const key = String(req.params.key);
  if (!/^\d{4}-\d{2}$/.test(key)) throw bad('Fatura inválida');
  markInvoicePaid(idParam(req.params.id), key, req.body?.paid !== false);
  res.json({ ok: true });
});

api.post('/goals/:id/contributions', (req, res) => {
  const goalId = idParam(req.params.id);
  const c = contributionSchema.parse(req.body);
  const saved = get<{ s: number }>('SELECT COALESCE(SUM(amount),0) AS s FROM goal_contributions WHERE goal_id = ?', goalId)!.s;
  if (saved + c.amount < 0) throw bad('A retirada é maior que o valor guardado na meta');
  run('INSERT INTO goal_contributions (goal_id, amount, date, note) VALUES (?,?,?,?)', goalId, c.amount, c.date, c.note);
  res.status(201).json({ ok: true });
});
api.delete('/contributions/:id', (req, res) => {
  run('DELETE FROM goal_contributions WHERE id = ?', idParam(req.params.id));
  res.json({ ok: true });
});

api.put('/settings', (req, res) => {
  const s = settingsSchema.parse(req.body);
  transaction(() => { for (const [k, v] of Object.entries(s)) if (v !== undefined) setSetting(k, v); });
  res.json({ ok: true });
});

api.get('/backup', (_req, res) => {
  const b = exportBackup();
  res.setHeader('Content-Disposition', `attachment; filename="backup-financeiro-${b.exported_at.slice(0, 10)}.json"`);
  res.json(b);
});
api.post('/restore', (req, res) => res.json(restoreBackup(req.body)));
api.post('/demo/clear', (_req, res) => res.json(clearDemo()));
api.post('/reset', (req, res) => {
  if (req.body?.confirm !== 'RESETAR') throw bad('Confirmação inválida');
  res.json(resetUserData());
});

api.get('/integrations', (_req, res) => {
  res.json({ providers: providers.map((p) => ({ id: p.id, name: p.name })), connections: all('SELECT * FROM bank_connections') });
});
