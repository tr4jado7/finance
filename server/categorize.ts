import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, transaction, bad } from './db.ts';
import { buildCategorizer, merchantKey, norm, rulePattern, type CatInfo, type CatRule, type Categorizer, type CatSource } from '../shared/categorize.ts';

export const categorizeRouter = Router();
type Kind = 'income' | 'expense';

const othersIds = () => all<{ id: number }>("SELECT id FROM categories WHERE lower(name) = 'outros'").map((r) => r.id);

export function loadCategorizer(): Categorizer {
  const cats = all<CatInfo>('SELECT id, name, kind FROM categories');
  const rules = all<CatRule>('SELECT id, pattern, kind, category_id FROM category_rules');
  const history = all<{ description: string; type: Kind; category_id: number }>(
    "SELECT description, type, category_id FROM transactions WHERE type IN ('income','expense') AND category_id IS NOT NULL AND category_source IS NULL AND is_demo = 0",
  ).map((h) => [h.description, h.type, h.category_id] as [string, Kind, number]);
  return buildCategorizer(cats, rules, history);
}

function eligibleSql() {
  const others = othersIds();
  return `t.type IN ('income','expense') AND t.is_demo = 0 AND (t.category_id IS NULL OR t.category_source = 'auto'${others.length ? ` OR t.category_id IN (${others.join(',')})` : ''})`;
}

export interface ReviewGroup {
  key: string; kind: Kind; sample: string; pattern: string; count: number; total: number; first: string; last: string;
  ids: number[]; current: number | null; auto: boolean; suggestion: { category_id: number; source: CatSource } | null;
}
export function reviewGroups(): ReviewGroup[] {
  const c = loadCategorizer();
  const rows = all<{ id: number; type: Kind; description: string; amount: number; date: string; category_id: number | null; category_source: string | null }>(
    `SELECT t.id, t.type, t.description, t.amount, t.date, t.category_id, t.category_source FROM transactions t WHERE ${eligibleSql()} ORDER BY t.date DESC`);
  const others = new Set(othersIds());
  const groups = new Map<string, ReviewGroup & { votes: Map<string, number> }>();
  for (const r of rows) {
    const key = `${r.type}|${merchantKey(r.description)}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, kind: r.type, sample: r.description, pattern: rulePattern(r.description), count: 0, total: 0, first: r.date, last: r.date, ids: [], current: null, auto: false, suggestion: null, votes: new Map() };
      groups.set(key, g);
    }
    g.count++; g.total += r.amount; g.ids.push(r.id); g.first = r.date < g.first ? r.date : g.first;
    if (r.category_source === 'auto' && r.category_id && !others.has(r.category_id)) { g.auto = true; g.current = r.category_id; }
    const s = c.suggest(r.description, r.type);
    if (s) { const v = `${s.category_id}|${s.source}`; g.votes.set(v, (g.votes.get(v) ?? 0) + 1); }
  }
  return [...groups.values()].map(({ votes, ...g }) => {
    const best = [...votes].sort((a, b) => b[1] - a[1])[0];
    if (best) { const [id, source] = best[0].split('|'); g.suggestion = { category_id: Number(id), source: source as CatSource }; }
    return g;
  }).sort((a, b) => b.count - a.count || b.total - a.total);
}
categorizeRouter.get('/review', (_req, res) => res.json({ groups: reviewGroups(), rules: listRules() }));

const applySchema = z.object({
  items: z.array(z.object({
    ids: z.array(z.number().int().positive()).min(1).max(5000),
    category_id: z.number().int().positive(),
    rule: z.string().trim().max(80).nullable().optional(),
  })).min(1).max(2000),
});
export function applyCategories(body: unknown) {
  const v = applySchema.parse(body);
  const cats = new Map(all<CatInfo>('SELECT id, name, kind FROM categories').map((c) => [c.id, c]));
  let updated = 0, rules = 0;
  transaction(() => {
    for (const it of v.items) {
      const cat = cats.get(it.category_id);
      if (!cat) throw bad('Categoria não encontrada');
      const ph = it.ids.map(() => '?').join(',');
      const ids = all<{ id: number }>(`SELECT t.id FROM transactions t WHERE t.id IN (${ph}) AND t.type = ? AND ${eligibleSql()}`, ...it.ids, cat.kind).map((r) => r.id);
      if (!ids.length) continue;
      const ph2 = ids.map(() => '?').join(',');
      updated += Number(run(`UPDATE transactions SET category_id = ?, category_source = NULL, updated_at = datetime('now','localtime') WHERE id IN (${ph2})`, cat.id, ...ids).changes);
      run(`UPDATE transactions SET category_id = ? WHERE refund_of IN (${ph2})`, cat.id, ...ids);
      if (it.rule && norm(it.rule)) { saveRule(it.rule, cat.kind, cat.id); rules++; }
    }
  });
  return { updated, rules };
}
categorizeRouter.post('/apply', (req, res) => res.json(applyCategories(req.body)));


export const listRules = () => all<CatRule & { created_at: string }>('SELECT * FROM category_rules ORDER BY pattern');
export function saveRule(pattern: string, kind: Kind, categoryId: number) {
  const p = norm(pattern);
  if (p.length < 2) throw bad('Padrão muito curto');
  const cat = get<CatInfo>('SELECT id, name, kind FROM categories WHERE id = ?', categoryId);
  if (!cat || cat.kind !== kind) throw bad('Categoria inválida para este tipo');
  run('INSERT INTO category_rules (pattern, kind, category_id) VALUES (?,?,?) ON CONFLICT(kind, pattern) DO UPDATE SET category_id = excluded.category_id', p, kind, categoryId);
}
categorizeRouter.get('/rules', (_req, res) => res.json(listRules()));
categorizeRouter.post('/rules', (req, res) => {
  const v = z.object({ pattern: z.string().trim().min(2).max(80), kind: z.enum(['income', 'expense']), category_id: z.number().int().positive() }).parse(req.body);
  saveRule(v.pattern, v.kind, v.category_id);
  res.json(listRules());
});
categorizeRouter.delete('/rules/:id', (req, res) => { run('DELETE FROM category_rules WHERE id = ?', Number(req.params.id)); res.json(listRules()); });
