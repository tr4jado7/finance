import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Trash2, Wand2 } from 'lucide-react';
import { api, useAction } from '../lib/api.ts';
import { useLedger } from '../lib/ledger.ts';
import { fmtDate, money } from '../lib/format.ts';
import { Badge, Button, EmptyState, IconButton, Input, Modal, Segmented, Select, Toggle, cn, toast } from './ui.tsx';

interface Group {
  key: string; kind: 'income' | 'expense'; sample: string; pattern: string; count: number; total: number; first: string; last: string;
  ids: number[]; current: number | null; auto: boolean; suggestion: { category_id: number; source: string } | null;
}
interface Rule { id: number; pattern: string; kind: 'income' | 'expense'; category_id: number }
interface Pick { on: boolean; cat: string; rule: boolean; pattern: string }
const SOURCE_TONE: Record<string, 'accent' | 'info' | 'muted' | 'warn'> = { regra: 'accent', histórico: 'info', 'código da loja': 'warn', 'palavra-chave': 'muted', 'forma de pagamento': 'muted' };
const PAGE = 80;

export function CategorizeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, ledger } = useLedger();
  const action = useAction();
  const q = useQuery({ queryKey: ['categorize-review'], queryFn: () => api<{ groups: Group[]; rules: Rule[] }>('GET', '/categorize/review'), enabled: open });
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [filter, setFilter] = useState('');
  const [onlySuggested, setOnlySuggested] = useState(false);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    setPicks(Object.fromEntries(q.data.groups.map((g) => {
      const cat = g.current ?? g.suggestion?.category_id ?? null;
      const onlyHow = g.suggestion?.source === 'forma de pagamento' && (g.current == null || g.current === g.suggestion.category_id);
      return [g.key, { on: cat != null && !onlyHow, cat: cat ? String(cat) : '', rule: false, pattern: g.pattern }];
    })));
  }, [q.data]);

  const cats = useMemo(() => (data?.categories ?? []).filter((c) => c.kind === kind && c.name.toLowerCase() !== 'outros').sort((a, b) => a.name.localeCompare(b.name)), [data, kind]);
  const catName = (id: number) => data?.categories.find((c) => c.id === id)?.name ?? '?';
  const all = (q.data?.groups ?? []).filter((g) => g.kind === kind);
  const txById = useMemo(() => new Map((data?.transactions ?? []).map((t) => [t.id, t])), [data]);
  const nameOfGroup = (g: Group) => { const t = txById.get(g.ids[0]); return t && ledger ? ledger.nameOf(t) : g.sample; };
  const shown = all.filter((g) => (!onlySuggested || g.suggestion || g.auto) && (!filter || `${nameOfGroup(g)} ${g.sample}`.toLowerCase().includes(filter.toLowerCase())));
  const chosen = all.filter((g) => picks[g.key]?.on && picks[g.key]?.cat);
  const set = (key: string, patch: Partial<Pick>) => setPicks((p) => ({ ...p, [key]: { ...p[key], ...patch } }));

  const apply = async () => {
    const items = chosen.map((g) => ({ ids: g.ids, category_id: Number(picks[g.key].cat), rule: picks[g.key].rule ? picks[g.key].pattern : null }));
    if (!items.length) return toast('Marque ao menos um estabelecimento com categoria', 'error');
    setBusy(true);
    try {
      const r = await action<{ updated: number; rules: number }>('POST', '/categorize/apply', { items });
      toast(`${r.updated} lançamento(s) categorizado(s)${r.rules ? ` e ${r.rules} regra(s) criada(s)` : ''}`);
      await q.refetch();
    } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  const total = (q.data?.groups ?? []).reduce((s, g) => s + g.count, 0);

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Categorizar automaticamente"
      subtitle={q.data ? `${total} lançamento(s) sem categoria ou com categoria automática, em ${q.data.groups.length} estabelecimento(s). O que você já categorizou à mão não aparece aqui.` : 'Carregando…'}
      footer={<><Button variant="ghost" onClick={onClose}>Fechar</Button>
        <Button variant="primary" icon={Wand2} loading={busy} disabled={!chosen.length} onClick={apply}>Aplicar {chosen.length} grupo(s) · {chosen.reduce((s, g) => s + g.count, 0)} lançamento(s)</Button></>}>
      <div className="space-y-3">
        <p className="rounded-xl bg-surface-2/60 px-3 py-2 text-xs text-muted">
          Tudo é calculado neste computador. A sugestão vem, nesta ordem, das suas regras, do que você já escolheu para o mesmo estabelecimento,
          do código da loja informado pelo banco e de palavras-chave. Ao aplicar, a escolha passa a valer para as próximas importações.
          Sugestões só pela forma (“Pix enviado”, “TED/DOC”…) vêm desmarcadas: prefira dizer para quê foi (ex.: Família e amigos, Moradia).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented className="w-56" value={kind} onChange={(v) => { setKind(v); setLimit(PAGE); }} options={[{ value: 'expense', label: 'Despesas' }, { value: 'income', label: 'Receitas' }]} />
          <div className="relative min-w-40 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input className="h-9 pl-9" placeholder="Filtrar estabelecimento" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-xs text-muted"><Toggle checked={onlySuggested} onChange={setOnlySuggested} label="Só com sugestão" />Só com sugestão</label>
        </div>
        <div className="flex gap-3 text-xs">
          <button className="text-accent hover:underline" onClick={() => setPicks((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, shown.some((g) => g.key === k) && v.cat ? { ...v, on: true } : v])))}>Marcar os visíveis com categoria</button>
          <button className="text-muted hover:underline" onClick={() => setPicks((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, shown.some((g) => g.key === k) ? { ...v, on: false } : v])))}>Desmarcar visíveis</button>
        </div>

        {q.isLoading ? <p className="py-8 text-center text-sm text-muted">Analisando lançamentos…</p>
          : !shown.length ? <EmptyState icon={Wand2} title="Nada para categorizar aqui" text="Todos os lançamentos deste tipo já têm categoria escolhida por você." />
          : <div className="divide-y divide-line rounded-xl border border-line">{shown.slice(0, limit).map((g) => {
            const p = picks[g.key] ?? { on: false, cat: '', rule: false, pattern: g.pattern };
            return (
              <div key={g.key} className={cn('space-y-2 px-3 py-2.5', !p.on && 'opacity-70')}>
                <div className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1" checked={p.on} onChange={(e) => set(g.key, { on: e.target.checked })} aria-label={`Incluir ${g.sample}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{nameOfGroup(g)}</p>
                    {nameOfGroup(g) !== g.sample && <p className="truncate text-[11px] text-muted/80">{g.sample}</p>}
                    <p className="text-xs text-muted">{g.count} lançamento(s) · {money(g.total)} · {g.first === g.last ? fmtDate(g.first) : `${fmtDate(g.first)} a ${fmtDate(g.last)}`}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {g.auto ? <Badge tone="info">automática: {catName(g.current!)}</Badge> : g.suggestion && <Badge tone={SOURCE_TONE[g.suggestion.source] ?? 'muted'}>{g.suggestion.source}</Badge>}
                    <Select className="h-9 w-40" value={p.cat} onChange={(e) => set(g.key, { cat: e.target.value, on: !!e.target.value })} aria-label="Categoria">
                      <option value="">Escolher…</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </div>
                </div>
                {p.on && p.cat && (
                  <label className="ml-7 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <input type="checkbox" checked={p.rule} onChange={(e) => set(g.key, { rule: e.target.checked })} />
                    Criar regra: descrição contém
                    <Input className="h-7 w-48 text-xs" value={p.pattern} disabled={!p.rule} onChange={(e) => set(g.key, { pattern: e.target.value })} />
                  </label>
                )}
              </div>
            );
          })}</div>}
        {shown.length > limit && <Button size="sm" variant="ghost" className="w-full" onClick={() => setLimit(limit + PAGE)}>Mostrar mais ({shown.length - limit})</Button>}

        <div className="border-t border-line pt-3">
          <button className="text-xs text-muted hover:text-fg" onClick={() => setShowRules(!showRules)}>{showRules ? '▾' : '▸'} Minhas regras ({q.data?.rules.length ?? 0})</button>
          {showRules && <div className="mt-2 space-y-1">{(q.data?.rules ?? []).map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-lg bg-surface-2/60 px-3 py-1.5 text-xs">
              <span className="flex-1">“{r.pattern}” → <b>{catName(r.category_id)}</b> <span className="text-muted">({r.kind === 'expense' ? 'despesa' : 'receita'})</span></span>
              <IconButton icon={Trash2} label="Excluir regra" onClick={async () => { await action('DELETE', `/categorize/rules/${r.id}`); await q.refetch(); }} />
            </div>))}
            {!q.data?.rules.length && <p className="text-xs text-muted">Nenhuma regra. Marque “Criar regra” ao aplicar uma categoria.</p>}</div>}
        </div>
      </div>
    </Modal>
  );
}
