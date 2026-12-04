import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, transaction, bad } from './db.ts';
import { isoDate } from './validation.ts';
import { loadData } from './ledger.ts';
import { accountBalances } from '../shared/finance.ts';
import { positionAt, type InvTx } from '../shared/investments.ts';
import { normalizeDescription } from '../shared/recurrence.ts';
import {
  ASSET_CATS, DEDUCTION_CATS, DOC_KINDS, GAIN_CATS, INCOME_CATS, LIABILITY_CATS, calculate, parseRule, validDoc, type TaxData,
} from '../shared/tax.ts';

export const taxRouter = Router();
const num = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw bad('Identificador inválido'); return n; };
const yearOf = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 2000 || n > 2100) throw bad('Ano-calendário inválido'); return n; };
const NOW = "datetime('now','localtime')";

const text = (max = 200) => z.string().trim().max(max).default('');
const doc = z.string().trim().max(20).default('').refine((s) => !s || validDoc(s), 'CPF/CNPJ inválido (confira os dígitos)');
const date = isoDate.nullable().default(null);
const cents = z.number().int().min(0, 'Valor inválido').max(1e13);
const optCents = cents.nullable().default(null);
const keys = (o: Record<string, unknown>) => Object.keys(o) as [string, ...string[]];
const flag = z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0)).default(1);
const year = z.number().int().min(2000).max(2100);

const ENTITIES = {
  dependents: { table: 'tax_dependents', schema: z.object({ name: z.string().trim().min(1, 'Informe o nome').max(120), cpf: doc, relationship: text(60), birth_date: date, notes: text(2000) }) },
  income: {
    table: 'tax_income',
    schema: z.object({
      category: z.enum(keys(INCOME_CATS)), description: z.string().trim().min(1, 'Informe a descrição').max(200), payer: text(), payer_doc: doc,
      gross: cents, tax_withheld: cents.default(0), date, reviewed: flag, notes: text(2000),
    }).refine((x) => x.tax_withheld <= x.gross, 'O imposto retido não pode ser maior que o valor bruto'),
  },
  deductions: {
    table: 'tax_deductions',
    schema: z.object({
      category: z.enum(keys(DEDUCTION_CATS)), description: z.string().trim().min(1, 'Informe a descrição').max(200), beneficiary: text(120), provider: text(), provider_doc: doc,
      amount: cents.refine((v) => v > 0, 'Informe o valor pago'), date, payment_method: text(60), reviewed: flag, notes: text(2000),
    }),
  },
  assets: {
    table: 'tax_assets',
    schema: z.object({
      category: z.enum(keys(ASSET_CATS)), code: text(80), description: z.string().trim().min(1, 'Informe a discriminação do bem').max(1000), location: text(), doc,
      acquisition_date: date, acquisition_value: optCents, prev_value: optCents, curr_value: optCents, acquisition_form: text(120),
      disposal: z.enum(['vendido', 'baixado']).nullable().default(null), notes: text(2000),
    }),
  },
  liabilities: {
    table: 'tax_liabilities',
    schema: z.object({
      category: z.enum(keys(LIABILITY_CATS)), creditor: text(), doc, description: z.string().trim().min(1, 'Informe a descrição').max(1000),
      contract_date: date, original_value: optCents, prev_balance: optCents, curr_balance: optCents, payments: cents.default(0), notes: text(2000),
    }),
  },
  gains: {
    table: 'tax_capital_gains',
    schema: z.object({
      category: z.enum(keys(GAIN_CATS)), description: z.string().trim().min(1, 'Informe a descrição').max(200), acquisition_date: date, sale_date: isoDate,
      cost: optCents, sale_value: cents, fees: cents.default(0), tax_paid: cents.default(0), notes: text(2000),
    }),
  },
} as const;
type Entity = keyof typeof ENTITIES;
const entity = (s: string) => { if (!(s in ENTITIES)) throw bad('Cadastro desconhecido'); return ENTITIES[s as Entity]; };

export function loadTax(): TaxData {
  return {
    years: all('SELECT * FROM tax_years ORDER BY year'),
    rules: all('SELECT * FROM tax_rules ORDER BY year'),
    dependents: all('SELECT * FROM tax_dependents ORDER BY name'),
    income: all('SELECT * FROM tax_income ORDER BY date, id'),
    deductions: all('SELECT * FROM tax_deductions ORDER BY date, id'),
    assets: all('SELECT * FROM tax_assets ORDER BY category, id'),
    liabilities: all('SELECT * FROM tax_liabilities ORDER BY id'),
    gains: all('SELECT * FROM tax_capital_gains ORDER BY sale_date, id'),
    documents: all('SELECT id, year, kind, name, link_type, link_id, file_name, mime, size, notes, created_at FROM tax_documents ORDER BY id'),
    calculations: all('SELECT * FROM tax_calculations ORDER BY id DESC'),
    logs: all('SELECT * FROM tax_import_logs ORDER BY id DESC LIMIT 200'),
  } as unknown as TaxData;
}
taxRouter.get('/', (_req, res) => res.json(loadTax()));

export function saveEntity(name: string, body: Record<string, unknown>, id?: number) {
  const e = entity(name);
  const v = e.schema.parse(body) as Record<string, string | number | null>;
  const cols = Object.keys(v);
  if (id) {
    const r = run(`UPDATE ${e.table} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ${NOW} WHERE id = ?`, ...cols.map((c) => v[c]), id);
    if (!r.changes) throw bad('Registro não encontrado');
    return id;
  }
  const y = year.parse(body.year);
  return Number(run(`INSERT INTO ${e.table} (year, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`, y, ...cols.map((c) => v[c])).lastInsertRowid);
}
const LINK: Record<string, string> = { income: 'income', deductions: 'deduction', assets: 'asset', liabilities: 'liability', gains: 'gain' };

taxRouter.put('/years/:year', (req, res) => {
  const y = yearOf(req.params.year);
  const v = z.object({ status: z.enum(['em_preparacao', 'entregue', 'retificada']), receipt: text(40), notes: text(2000) }).parse(req.body);
  run(`INSERT INTO tax_years (year, status, receipt, notes) VALUES (?,?,?,?) ON CONFLICT(year) DO UPDATE SET status = excluded.status, receipt = excluded.receipt, notes = excluded.notes, updated_at = ${NOW}`,
    y, v.status, v.receipt, v.notes);
  res.json({ ok: true });
});
taxRouter.put('/rules/:year', (req, res) => {
  const y = yearOf(req.params.year);
  const v = z.object({ config: z.string().max(20000), source: text(300), source_url: text(500), status: z.enum(['validada', 'pendente']), notes: text(4000) }).parse(req.body);
  if (!parseRule({ year: y, config: v.config, source: '', source_url: '', status: 'pendente', notes: '', updated_at: '' }))
    throw bad('Configuração inválida: confira o JSON (faixas com "upTo", "rate" e "deduct", a última com "upTo": null; "simplified.cap"; "deductions.dependent").');
  if (v.status === 'validada' && !v.source.trim()) throw bad('Para marcar como validada, informe a fonte oficial');
  run(`INSERT INTO tax_rules (year, config, source, source_url, status, notes) VALUES (?,?,?,?,?,?)
    ON CONFLICT(year) DO UPDATE SET config = excluded.config, source = excluded.source, source_url = excluded.source_url, status = excluded.status, notes = excluded.notes, updated_at = ${NOW}`,
  y, v.config, v.source, v.source_url, v.status, v.notes);
  res.json({ ok: true });
});
taxRouter.delete('/rules/:year', (req, res) => { run('DELETE FROM tax_rules WHERE year = ?', yearOf(req.params.year)); res.json({ ok: true }); });

const CLASS_TO_ASSET: Record<string, [string, string]> = {
  acao: ['acoes', '03.01'], bdr: ['acoes', '03.01'], etf: ['etf', '07.09'], fii: ['fii', '07.03'], fundo: ['fundos', '07.01'],
  cdb: ['aplicacao', '04.02'], rdb: ['aplicacao', '04.02'], lc: ['aplicacao', '04.02'], debenture: ['aplicacao', '04.02'], rf_outros: ['aplicacao', '04.02'],
  tesouro_selic: ['aplicacao', '04.02'], tesouro_ipca: ['aplicacao', '04.02'], tesouro_pre: ['aplicacao', '04.02'], lci: ['aplicacao', '04.03'], lca: ['aplicacao', '04.03'],
  cripto: ['cripto', '08.02'], acao_int: ['exterior', ''], etf_int: ['exterior', ''], previdencia: ['outros', ''], outros: ['outros', ''],
};
const CLASS_TO_GAIN: Record<string, string> = { acao: 'acao', etf: 'etf', fii: 'fii', bdr: 'bdr', cripto: 'cripto', acao_int: 'internacional', etf_int: 'internacional', outros: 'outros' };
function incomeCategory(type: string, cls: string) {
  if (type === 'dividend') return 'dividendos';
  if (type === 'fii') return 'rend_fii';
  if (type === 'jcp') return 'jcp';
  if (type === 'fund') return 'fundos';
  if (type === 'coupon' || type === 'interest') {
    if (cls === 'lci' || cls === 'lca') return 'lci_lca';
    if (cls.startsWith('tesouro')) return 'tesouro';
    if (cls === 'cdb') return 'cdb';
    return ['rdb', 'lc', 'debenture', 'rf_outros'].includes(cls) ? 'aplicacoes' : 'nao_classificado';
  }
  return 'nao_classificado';
}
const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function upsertImportedIncome(y: number, origin: string, ref: string, row: { category: string; description: string; payer: string; gross: number; tax_withheld: number; date: string; months: Record<string, number>; notes: string }) {
  const ex = get<{ id: number; reviewed: number }>('SELECT id, reviewed FROM tax_income WHERE year = ? AND origin = ? AND origin_ref = ?', y, origin, ref);
  if (ex) {
    if (ex.reviewed) return 'skipped';
    run(`UPDATE tax_income SET gross = ?, tax_withheld = ?, date = ?, months = ?, updated_at = ${NOW} WHERE id = ?`, row.gross, row.tax_withheld, row.date, JSON.stringify(row.months), ex.id);
    return 'updated';
  }
  run('INSERT INTO tax_income (year, category, description, payer, gross, tax_withheld, date, months, reviewed, notes, origin, origin_ref) VALUES (?,?,?,?,?,?,?,?,0,?,?,?)',
    y, row.category, row.description, row.payer, row.gross, row.tax_withheld, row.date, JSON.stringify(row.months), row.notes, origin, ref);
  return 'created';
}
const insertIgnore = (table: string, row: Record<string, string | number | null>) => {
  const cols = Object.keys(row);
  return run(`INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((c) => row[c])).changes > 0;
};

export function importFromApp(y: number, sources: string[]) {
  const data = loadData();
  const start = `${y}-01-01`, end = `${y}-12-31`, prevEnd = `${y - 1}-12-31`;
  const report: Record<string, { created: number; updated: number; skipped: number }> = {};
  const count = (src: string, r: 'created' | 'updated' | 'skipped') => { (report[src] ??= { created: 0, updated: 0, skipped: 0 })[r]++; };
  transaction(() => {
    if (sources.includes('receitas')) {
      const invCat = new Set(data.categories.filter((c) => c.name.toLowerCase() === 'investimentos').map((c) => c.id));
      const txs = data.transactions.filter((t) => t.type === 'income' && t.date >= start && t.date <= end && !t.is_demo && !(t.category_id && invCat.has(t.category_id)));
      const groups = new Map<string, typeof txs>();
      for (const t of txs) { const k = normalizeDescription(t.description) || t.description; groups.set(k, [...(groups.get(k) ?? []), t]); }
      for (const [k, g] of groups) {
        const months: Record<string, number> = {};
        for (const t of g) months[t.date.slice(0, 7)] = (months[t.date.slice(0, 7)] ?? 0) + t.amount;
        const last = g.reduce((a, b) => (b.date > a.date ? b : a));
        count('receitas', upsertImportedIncome(y, 'receita', `desc:${k}`, {
          category: 'nao_classificado', description: last.description, payer: '', gross: g.reduce((s, t) => s + t.amount, 0), tax_withheld: 0, date: last.date, months,
          notes: `Importado de ${g.length} receita(s) do app. Classifique a natureza tributária e confira com o informe de rendimentos (valor bruto e imposto retido).`,
        }));
      }
    }
    if (sources.includes('investimentos')) {
      const inv = { investment_transactions: data.investment_transactions ?? [], investment_prices: data.investment_prices ?? [], investment_income: data.investment_income ?? [] };
      const cls = new Map((data.investment_classes ?? []).map((c) => [c.id, c.key]));
      const inst = new Map((data.investment_institutions ?? []).map((i) => [i.id, i.name]));
      for (const a of (data.investments ?? []).filter((x) => !x.is_demo)) {
        const ck = cls.get(a.class_id) ?? 'outros';
        const byType = new Map<string, typeof inv.investment_income>();
        for (const i of inv.investment_income.filter((i) => i.investment_id === a.id && i.status === 'received' && i.date >= start && i.date <= end))
          byType.set(i.type, [...(byType.get(i.type) ?? []), i]);
        for (const [type, rows] of byType) {
          const months: Record<string, number> = {};
          for (const r of rows) months[r.date.slice(0, 7)] = (months[r.date.slice(0, 7)] ?? 0) + r.gross;
          count('investimentos', upsertImportedIncome(y, 'inv_income', `${a.id}:${type}`, {
            category: incomeCategory(type, ck), description: `${a.name}${a.ticker ? ` (${a.ticker})` : ''}`, payer: inst.get(a.institution_id ?? 0) ?? a.issuer,
            gross: rows.reduce((s, r) => s + r.gross, 0), tax_withheld: rows.reduce((s, r) => s + r.tax, 0), date: rows[rows.length - 1].date, months,
            notes: `Importado de ${rows.length} rendimento(s) do módulo de investimentos. Confira a classificação e o CNPJ da fonte pagadora no informe.`,
          }));
        }
        const prev = positionAt(a, inv, prevEnd), curr = positionAt(a, inv, end);
        const movedInYear = inv.investment_transactions.some((t) => t.investment_id === a.id && t.date >= start && t.date <= end);
        if (prev.cost > 0 || curr.cost > 0 || movedInYear) {
          const [category, code0] = CLASS_TO_ASSET[ck] ?? ['outros', ''];
          const code = ck === 'cripto' && a.ticker.toUpperCase() === 'BTC' ? '08.01' : code0;
          const qty = curr.usesQuantity && curr.qty > 0 ? ` ${curr.qty.toLocaleString('pt-BR', { maximumFractionDigits: 8 })} unidade(s), preço médio R$ ${brl(Math.round(curr.avgPrice ?? 0))}.` : '';
          const ok = insertIgnore('tax_assets', {
            year: y, category, code, description: `${a.name}${a.ticker ? ` (${a.ticker})` : ''}.${qty} Custo de aquisição.${inst.get(a.institution_id ?? 0) ? ` Custódia: ${inst.get(a.institution_id ?? 0)}.` : ''}`,
            location: inst.get(a.institution_id ?? 0) ?? '', doc: '', acquisition_date: a.start_date, acquisition_value: curr.contributed || prev.contributed || null,
            prev_value: prev.cost, curr_value: curr.cost, acquisition_form: 'Compra/aplicação', disposal: prev.cost > 0 && curr.cost === 0 ? 'vendido' : null,
            notes: ck === 'previdencia' ? 'Previdência: PGBL não é declarado em bens; VGBL sim. Confira.' : 'Valores pelo custo de aquisição, não pelo valor de mercado. Confira com o informe da instituição.',
            origin: 'investimento', origin_ref: String(a.id),
          });
          count('investimentos', ok ? 'created' : 'skipped');
        }
        const gainCat = CLASS_TO_GAIN[ck];
        if (gainCat) {
          const mine = inv.investment_transactions.filter((t) => t.investment_id === a.id);
          for (const t of mine.filter((t) => (t.type === 'sell' || t.type === 'withdrawal') && t.date >= start && t.date <= end)) {
            const before = mine.filter((x) => x.date < t.date || (x.date === t.date && x.id < t.id));
            const pos = positionAt(a, { investment_transactions: before as InvTx[], investment_prices: [], investment_income: [] }, t.date);
            const cost = pos.usesQuantity && pos.qty > 0 && t.quantity ? Math.round(pos.cost * Math.min(1, t.quantity / pos.qty)) : null;
            const firstBuy = mine.filter((x) => x.type === 'buy' || x.type === 'contribution').map((x) => x.date).sort()[0] ?? null;
            const ok = insertIgnore('tax_capital_gains', {
              year: y, category: gainCat, description: `Venda de ${a.name}${a.ticker ? ` (${a.ticker})` : ''}${t.quantity ? ` — ${t.quantity.toLocaleString('pt-BR', { maximumFractionDigits: 8 })} un.` : ''}`,
              acquisition_date: firstBuy, sale_date: t.date, cost, sale_value: t.amount, fees: t.fees, tax_paid: 0,
              notes: cost == null ? 'Sem quantidade/custo para apurar: informe o custo de aquisição.' : 'Custo pelo preço médio na data da venda.',
              origin: 'inv_tx', origin_ref: String(t.id),
            });
            count('investimentos', ok ? 'created' : 'skipped');
          }
        }
      }
    }
    if (sources.includes('contas')) {
      const prevB = accountBalances(data, prevEnd), currB = accountBalances(data, end);
      const CAT: Record<string, [string, string]> = { checking: ['conta', '06.01'], payment: ['conta', '06.01'], savings: ['poupanca', '04.01'], cash: ['especie', '06.02'], investment: ['aplicacao', '04.02'] };
      for (const a of data.accounts.filter((x) => !x.is_demo)) {
        const p = prevB.get(a.id) ?? 0, c = currB.get(a.id) ?? 0;
        if (!p && !c) continue;
        const [category, code] = CAT[a.type] ?? ['conta', '06.01'];
        const ok = insertIgnore('tax_assets', {
          year: y, category, code, description: `${a.name}${a.institution ? ` — ${a.institution}` : ''}`, location: a.institution, doc: '',
          acquisition_date: null, acquisition_value: null, prev_value: Math.max(0, p), curr_value: Math.max(0, c), acquisition_form: '', disposal: null,
          notes: 'Saldo em 31/12 calculado pelo app. Confira com o informe bancário (agência, conta e CNPJ do banco).', origin: 'conta', origin_ref: String(a.id),
        });
        count('contas', ok ? 'created' : 'skipped');
      }
    }
    for (const [src, r] of Object.entries(report))
      run('INSERT INTO tax_import_logs (year, source, created, skipped, details) VALUES (?,?,?,?,?)', y, src, r.created, r.skipped, r.updated ? `${r.updated} atualizado(s)` : '');
  });
  return report;
}
taxRouter.post('/import/:year', (req, res) => {
  const { sources } = z.object({ sources: z.array(z.enum(['receitas', 'investimentos', 'contas'])).min(1, 'Escolha o que importar') }).parse(req.body);
  res.json(importFromApp(yearOf(req.params.year), sources));
});

const HINTS: [RegExp, string | null, string][] = [
  [/farm[aá]cia|drogaria|droga ?raia|pague ?menos|panvel/i, 'informativa', 'Remédios de farmácia não são dedutíveis (salvo se incluídos na conta do hospital).'],
  [/curso|idioma|ingl[eê]s|academia|gin[aá]stica/i, null, 'Cursos livres, idiomas e academia não são dedutíveis.'],
  [/odont|dent/i, 'odonto', ''],
  [/plano de sa[uú]de|unimed|amil|hapvida|sulam[eé]rica|bradesco sa[uú]de|notredame|porto sa[uú]de/i, 'plano_saude', 'Só a parte paga por você.'],
  [/escola|col[eé]gio|faculdade|universidade|mensalidade|educa[cç]/i, 'educacao', 'Só ensino regular; limite anual por pessoa.'],
  [/sa[uú]de|m[eé]dic|hospital|cl[ií]nic|laborat|exame|psic|fisio|fono|terapia/i, 'medica', ''],
];
export function suggestDeductions(y: number) {
  const data = loadData();
  const cats = new Map(data.categories.map((c) => [c.id, c.name]));
  const done = new Set(all<{ r: string }>("SELECT origin_ref r FROM tax_deductions WHERE year = ? AND origin = 'despesa'", y).map((x) => x.r));
  const refunded = new Map<number, number>();
  for (const t of data.transactions) if (t.type === 'refund' && t.refund_of) refunded.set(t.refund_of, (refunded.get(t.refund_of) ?? 0) + t.amount);
  const out = [];
  for (const t of data.transactions) {
    if (t.type !== 'expense' || t.is_demo || t.date < `${y}-01-01` || t.date > `${y}-12-31` || done.has(String(t.id))) continue;
    const text = `${t.description} ${cats.get(t.category_id ?? 0) ?? ''}`;
    const hit = HINTS.find(([re]) => re.test(text));
    if (!hit) continue;
    const amount = t.amount - (refunded.get(t.id) ?? 0);
    if (amount <= 0) continue;
    out.push({ tx_id: t.id, date: t.date, description: t.description, category_name: cats.get(t.category_id ?? 0) ?? '', amount, suggestion: hit[1], warning: hit[2] });
  }
  return out;
}
taxRouter.get('/suggest/:year', (req, res) => res.json(suggestDeductions(yearOf(req.params.year))));
taxRouter.post('/deductions/from-expenses', (req, res) => {
  const v = z.object({ year, items: z.array(z.object({ tx_id: z.number().int().positive(), category: z.enum(keys(DEDUCTION_CATS)) })).min(1).max(2000) }).parse(req.body);
  const sug = new Map(suggestDeductions(v.year).map((s) => [s.tx_id, s]));
  let created = 0;
  transaction(() => {
    for (const it of v.items) {
      const s = sug.get(it.tx_id);
      if (!s) continue;
      if (insertIgnore('tax_deductions', {
        year: v.year, category: it.category, description: s.description, beneficiary: '', provider: s.description, provider_doc: '', amount: s.amount, date: s.date,
        payment_method: '', reviewed: 1, notes: 'Importado de uma despesa do app. Informe o CPF/CNPJ do prestador e anexe o comprovante.', origin: 'despesa', origin_ref: String(s.tx_id),
      })) created++;
    }
    run('INSERT INTO tax_import_logs (year, source, created, skipped) VALUES (?,?,?,?)', v.year, 'despesas', created, v.items.length - created);
  });
  res.json({ created });
});

export function copyToNextYear(y: number) {
  const next = y + 1;
  const fixed = new Set(['imovel', 'veiculo', 'participacao', 'outros']);
  const r = { dependents: 0, assets: 0, liabilities: 0 };
  transaction(() => {
    for (const d of all<Record<string, string | number | null>>('SELECT * FROM tax_dependents WHERE year = ?', y))
      if (insertIgnore('tax_dependents', { year: next, name: d.name, cpf: d.cpf, relationship: d.relationship, birth_date: d.birth_date, notes: d.notes, origin: 'copia', origin_ref: `dep:${d.id}`, is_demo: d.is_demo })) r.dependents++;
    for (const a of all<Record<string, string | number | null>>('SELECT * FROM tax_assets WHERE year = ? AND disposal IS NULL', y))
      if (insertIgnore('tax_assets', {
        year: next, category: a.category, code: a.code, description: a.description, location: a.location, doc: a.doc, acquisition_date: a.acquisition_date,
        acquisition_value: a.acquisition_value, prev_value: a.curr_value, curr_value: fixed.has(String(a.category)) ? a.curr_value : null, acquisition_form: a.acquisition_form, disposal: null,
        notes: a.notes, origin: 'copia', origin_ref: `bem:${a.id}`, is_demo: a.is_demo,
      })) r.assets++;
    for (const l of all<Record<string, string | number | null>>('SELECT * FROM tax_liabilities WHERE year = ? AND COALESCE(curr_balance, 0) > 0', y))
      if (insertIgnore('tax_liabilities', {
        year: next, category: l.category, creditor: l.creditor, doc: l.doc, description: l.description, contract_date: l.contract_date, original_value: l.original_value,
        prev_balance: l.curr_balance, curr_balance: null, payments: 0, notes: l.notes, origin: 'copia', origin_ref: `div:${l.id}`, is_demo: l.is_demo,
      })) r.liabilities++;
  });
  return r;
}
taxRouter.post('/copy/:year', (req, res) => res.json(copyToNextYear(yearOf(req.params.year))));

const MAX_FILE = 15 * 1024 * 1024;
const MAGIC: Record<string, (b: Buffer) => boolean> = {
  'application/pdf': (b) => b.subarray(0, 1024).includes('%PDF-'),
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
};
export function checkFile(f: { name: string; mime: string; data: string }) {
  if (!MAGIC[f.mime]) throw bad('Formato não aceito: envie PDF, PNG ou JPEG');
  const buf = Buffer.from(f.data, 'base64');
  if (!buf.length) throw bad('Arquivo vazio');
  if (buf.length > MAX_FILE) throw bad('Arquivo maior que 15 MB');
  if (!MAGIC[f.mime](buf)) throw bad('O conteúdo do arquivo não corresponde ao formato informado');
  return { file_name: f.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 150), mime: f.mime, size: buf.length, data: buf };
}
const docSchema = z.object({
  kind: z.enum(keys(DOC_KINDS)), name: z.string().trim().min(1, 'Informe o nome do documento').max(150),
  link_type: z.enum(['income', 'deduction', 'asset', 'liability', 'gain']).nullable().default(null), link_id: z.number().int().positive().nullable().default(null),
  notes: text(2000), file: z.object({ name: z.string().min(1).max(255), mime: z.string(), data: z.string() }).nullable().optional(),
});
const LINK_TABLE: Record<string, string> = { income: 'tax_income', deduction: 'tax_deductions', asset: 'tax_assets', liability: 'tax_liabilities', gain: 'tax_capital_gains' };
function saveDocument(body: Record<string, unknown>, id?: number) {
  const v = docSchema.parse(body);
  const y = id ? get<{ year: number }>('SELECT year FROM tax_documents WHERE id = ?', id)?.year : year.parse(body.year);
  if (!y) throw bad('Documento não encontrado');
  if (v.link_type && v.link_id && !get(`SELECT 1 FROM ${LINK_TABLE[v.link_type]} WHERE id = ? AND year = ?`, v.link_id, y)) throw bad('O lançamento vinculado não existe neste ano-calendário');
  const link = v.link_type && v.link_id ? [v.link_type, v.link_id] : [null, null];
  const f = v.file ? checkFile(v.file) : null;
  if (id) {
    run(`UPDATE tax_documents SET kind = ?, name = ?, link_type = ?, link_id = ?, notes = ?, updated_at = ${NOW} WHERE id = ?`, v.kind, v.name, link[0], link[1], v.notes, id);
    if (f) run('UPDATE tax_documents SET file_name = ?, mime = ?, size = ?, data = ? WHERE id = ?', f.file_name, f.mime, f.size, f.data, id);
    if (v.file === null) run('UPDATE tax_documents SET file_name = NULL, mime = NULL, size = NULL, data = NULL WHERE id = ?', id);
    return id;
  }
  return Number(run('INSERT INTO tax_documents (year, kind, name, link_type, link_id, notes, file_name, mime, size, data) VALUES (?,?,?,?,?,?,?,?,?,?)',
    y, v.kind, v.name, link[0], link[1], v.notes, f?.file_name ?? null, f?.mime ?? null, f?.size ?? null, f?.data ?? null).lastInsertRowid);
}
taxRouter.post('/documents', (req, res) => res.json({ id: saveDocument(req.body) }));
taxRouter.put('/documents/:id', (req, res) => res.json({ id: saveDocument(req.body, num(req.params.id)) }));
taxRouter.delete('/documents/:id', (req, res) => { run('DELETE FROM tax_documents WHERE id = ?', num(req.params.id)); res.json({ ok: true }); });
taxRouter.get('/documents/:id/file', (req, res) => {
  const d = get<{ file_name: string; mime: string; data: Uint8Array }>('SELECT file_name, mime, data FROM tax_documents WHERE id = ? AND data IS NOT NULL', num(req.params.id));
  if (!d) throw bad('Documento sem arquivo');
  res.setHeader('Content-Type', d.mime);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(d.file_name)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.send(Buffer.from(d.data));
});

taxRouter.post('/calculations/:year', (req, res) => {
  const y = yearOf(req.params.year);
  const c = calculate(loadTax(), y);
  if (!c.complete || !c.simple) throw bad('Sem regras cadastradas para este ano: não há apuração para salvar');
  const pick = c.best === 'simple' ? c.simple : c.complete;
  const result = { taxable: c.taxable, exempt: c.exempt, exclusive: c.exclusive, withheld: c.withheld, complete: c.complete, simple: c.simple, best: c.best, due: pick.due, balance: pick.balance, deductions: c.complete.deductions };
  res.json({ id: Number(run('INSERT INTO tax_calculations (year, model, result, rules_status) VALUES (?,?,?,?)', y, c.best ?? 'complete', JSON.stringify(result), c.rule?.status ?? 'pendente').lastInsertRowid) });
});
taxRouter.delete('/calculations/:id', (req, res) => { run('DELETE FROM tax_calculations WHERE id = ?', num(req.params.id)); res.json({ ok: true }); });

export function clearUnclassified(y: number) {
  return transaction(() => {
    const ids = all<{ id: number }>("SELECT id FROM tax_income WHERE year = ? AND category = 'nao_classificado' AND reviewed = 0 AND origin IS NOT NULL", y).map((r) => r.id);
    for (const id of ids) { run("UPDATE tax_documents SET link_type = NULL, link_id = NULL WHERE link_type = 'income' AND link_id = ?", id); run('DELETE FROM tax_income WHERE id = ?', id); }
    return ids.length;
  });
}
taxRouter.delete('/unclassified/:year', (req, res) => res.json({ removed: clearUnclassified(yearOf(req.params.year)) }));

taxRouter.post('/:entity', (req, res) => res.json({ id: saveEntity(req.params.entity, req.body) }));
taxRouter.put('/:entity/:id', (req, res) => res.json({ id: saveEntity(req.params.entity, req.body, num(req.params.id)) }));
taxRouter.delete('/:entity/:id', (req, res) => {
  const e = entity(req.params.entity), id = num(req.params.id);
  transaction(() => {
    if (LINK[req.params.entity]) run('UPDATE tax_documents SET link_type = NULL, link_id = NULL WHERE link_type = ? AND link_id = ?', LINK[req.params.entity], id);
    run(`DELETE FROM ${e.table} WHERE id = ?`, id);
  });
  res.json({ ok: true });
});
