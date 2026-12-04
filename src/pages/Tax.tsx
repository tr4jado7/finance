import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle, CheckCircle2, Copy, Download, Eye, FileText, Import, Info, Landmark, Plus, Printer, Save, ShieldAlert, Sparkles, Trash2, Upload,
} from 'lucide-react';
import { api, useAction } from '../lib/api.ts';
import { downloadFile, fmtDate, money, monthLabel, toCSV } from '../lib/format.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, PageHeader, PageSkeleton, Progress, Select, TabNav, Textarea, cn, confirm, toast, useForm } from '../components/ui.tsx';
import { Donut, StackedBars } from '../components/charts.tsx';
import {
  Cents, DateCell, Doc, ENTITY, EntityModal, EntityTable, groupTone, useEntityModal, useTax, type Col, type EntityKey,
} from '../components/TaxForms.tsx';
import {
  ASSET_CATS, DEDUCTION_CATS, DOC_KINDS, GAIN_CATS, INCOME_CATS, INCOME_GROUPS, LIABILITY_CATS, NOT_VALIDATED,
  alerts as buildAlerts, calculate, completeness, deductionKey, duplicates, exportRows, forYear, gainResult, gainsReport, incomeByMonth, incomeGroup, incomeKey, maskDoc, wealth,
  type Calc, type IncomeGroup, type TaxAsset, type TaxData, type TaxDeduction, type TaxDependent, type TaxDocument, type TaxGain, type TaxIncome, type TaxLiability,
} from '../../shared/tax.ts';

const BASE = '/imposto-de-renda';
const TABS: [string, string][] = [['', 'Visão geral'], ['rendimentos', 'Rendimentos'], ['deducoes', 'Deduções'], ['bens', 'Bens e direitos'], ['dividas', 'Dívidas e ônus'],
  ['operacoes', 'Investimentos e operações'], ['documentos', 'Documentos'], ['apuracao', 'Apuração'], ['revisao', 'Revisão da declaração'], ['configuracoes', 'Configurações tributárias']];
const PALETTE = ['#22c55e', '#3b82f6', '#f97316', '#a855f7', '#eab308', '#ec4899', '#14b8a6', '#ef4444', '#64748b', '#84cc16', '#06b6d4', '#f43f5e'];
const GROUP_COLOR: Record<IncomeGroup, string> = { tributavel: '#f97316', isento: '#22c55e', exclusivo: '#3b82f6', pendente: '#ef4444' };
const DISCLAIMER = 'Estimativa para organização e conferência. Não é a declaração oficial e não substitui o programa da Receita Federal.';

interface V { d: TaxData; year: number; calc: Calc; docs: (t: TaxDocument['link_type']) => Set<number>; edit: (e: EntityKey, row?: unknown) => void }
const rowBody = (entity: EntityKey, r: Record<string, unknown>) => Object.fromEntries(ENTITY[entity].fields.map((f) =>
  [f.k, r[f.k] ?? (f.type === 'money' ? 0 : f.type === 'optmoney' || f.type === 'date' || f.k === 'disposal' ? null : '')]));
const sum = <T,>(xs: T[], f: (x: T) => number | null) => xs.reduce((s, x) => s + (f(x) ?? 0), 0);
const csv = (kind: Parameters<typeof exportRows>[0], d: TaxData, year: number, name: string) => downloadFile(`ir-${year}-${name}.csv`, toCSV(exportRows(kind, d, year)));

const Kpi = ({ label, children, hint, tone }: { label: string; children: ReactNode; hint?: ReactNode; tone?: string }) => (
  <Card className="p-4"><p className="text-xs text-muted">{label}</p><div className={cn('mt-1 text-lg font-semibold', tone)}>{children}</div>{hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}</Card>
);
const Note = ({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) => (
  <div className={cn('flex items-start gap-2 rounded-xl px-3 py-2.5 text-xs', tone === 'warn' ? 'bg-warn/10 text-warn' : 'bg-surface-2 text-muted')}>
    {tone === 'warn' ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> : <Info className="mt-0.5 size-3.5 shrink-0" />}<div>{children}</div></div>
);

export default function Tax() {
  const q = useTax();
  const [year, setYearState] = useState(() => Number(localStorage.getItem('fin.taxYear')) || new Date().getFullYear());
  const setYear = (y: number) => { localStorage.setItem('fin.taxYear', String(y)); setYearState(y); };
  const modal = useEntityModal();
  const section = useLocation().pathname.split('/').filter(Boolean)[1] ?? '';
  const d = q.data;
  const v = useMemo<V | null>(() => {
    if (!d) return null;
    const calc = calculate(d, year);
    const docs = (t: TaxDocument['link_type']) => new Set(forYear(d.documents, year).filter((x) => x.link_type === t && x.file_name).map((x) => x.link_id!));
    return { d, year, calc, docs, edit: (e, row) => modal.open(e, (row as never) ?? null) };
  }, [d, year]);
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !v || !d) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const now = new Date().getFullYear();
  const years = [...new Set([now - 3, now - 2, now - 1, now, ...d.rules.map((r) => r.year), ...d.years.map((y) => y.year), ...d.income.map((r) => r.year), ...d.assets.map((r) => r.year)])].sort((a, b) => b - a);
  const dependents = forYear(d.dependents, year).map((x) => x.name);
  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <PageHeader title="Imposto de Renda" subtitle={DISCLAIMER}
          actions={<div className="flex items-center gap-2"><span className="text-xs text-muted">Ano-calendário</span>
            <Select className="w-28" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Ano-calendário">{years.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
            <Badge tone="muted">Exercício {year + 1}</Badge></div>} />
      </div>
      <TabNav label="Seções do Imposto de Renda" items={TABS.map(([path, label]) => ({ to: `${BASE}${path ? '/' + path : ''}`, label, active: section === path }))}>
        {section === 'rendimentos' ? <IncomeSection v={v} /> : section === 'deducoes' ? <DeductionsSection v={v} />
          : section === 'bens' ? <AssetsSection v={v} /> : section === 'dividas' ? <LiabilitiesSection v={v} />
          : section === 'operacoes' ? <GainsSection v={v} /> : section === 'documentos' ? <DocumentsSection v={v} />
          : section === 'apuracao' ? <CalcSection v={v} /> : section === 'revisao' ? <ReviewSection v={v} />
          : section === 'configuracoes' ? <RulesSection v={v} setYear={setYear} /> : <Overview v={v} />}
      </TabNav>
      {modal.state && <EntityModal entity={modal.state.entity} row={modal.state.row} year={year} onClose={modal.close} extraList={{ beneficiary: dependents }} />}
    </div>
  );
}

function RuleBanner({ calc }: { calc: Calc }) {
  if (!calc.cfg) return <Note tone="warn">Não há tabela de regras para {calc.year}. Cadastre em Configurações tributárias; até lá o imposto não é calculado.</Note>;
  if (!calc.validated) return <Note tone="warn">{NOT_VALIDATED} Os valores abaixo são provisórios.</Note>;
  return <Note>Regras de {calc.year} validadas · fonte: {calc.rule?.source}. {DISCLAIMER}</Note>;
}
function Overview({ v }: { v: V }) {
  const { d, year, calc } = v;
  const nav = useNavigate();
  const al = buildAlerts(d, year, calc), comp = completeness(d, year, calc);
  const pick = calc.best === 'simple' ? calc.simple : calc.complete;
  const inc = forYear(d.income, year);
  const byCat = Object.entries(inc.reduce<Record<string, number>>((m, i) => ({ ...m, [i.category]: (m[i.category] ?? 0) + i.gross }), {}))
    .filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]).map(([k, x], i) => ({ name: INCOME_CATS[k]?.label ?? k, value: x, color: PALETTE[i % PALETTE.length] }));
  const groups: IncomeGroup[] = ['tributavel', 'isento', 'exclusivo', 'pendente'];
  const perGroup = groups.map((g) => incomeByMonth(inc.filter((i) => incomeGroup(i.category) === g), year));
  const monthly = Object.keys(perGroup[0]).map((k) => ({ key: k, ...Object.fromEntries(groups.map((g, i) => [g, perGroup[i][k]])) }));
  const deds = forYear(d.deductions, year);
  const dedCat = Object.entries(deds.reduce<Record<string, number>>((m, x) => ({ ...m, [x.category]: (m[x.category] ?? 0) + x.amount }), {}))
    .map(([k, x], i) => ({ name: DEDUCTION_CATS[k]?.label ?? k, value: x, color: PALETTE[i % PALETTE.length] }));
  const assets = forYear(d.assets, year);
  const assetCat = Object.entries(assets.reduce<Record<string, number>>((m, x) => ({ ...m, [x.category]: (m[x.category] ?? 0) + (x.curr_value ?? 0) }), {}))
    .filter(([, x]) => x > 0).map(([k, x], i) => ({ name: ASSET_CATS[k]?.label ?? k, value: x, color: PALETTE[i % PALETTE.length] }));
  const dataYears = [...new Set([...d.income, ...d.assets, ...d.deductions].map((r) => r.year))].sort();
  const compare = dataYears.map((y) => { const c = calculate(d, y); const p = c.best === 'simple' ? c.simple : c.complete; return { y, c, due: p?.due ?? null, net: wealth(d, y).currNet }; });
  return (
    <>
      <RuleBanner calc={calc} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Rendimentos tributáveis"><Money0 v={calc.taxable} /></Kpi>
        <Kpi label="Isentos e não tributáveis"><Money0 v={calc.exempt} /></Kpi>
        <Kpi label="Tributação exclusiva" hint={`Retido na fonte (definitivo): ${money(calc.exclusiveWithheld)}`}><Money0 v={calc.exclusive} /></Kpi>
        <Kpi label="Deduções consideradas" hint="Modelo completo, já com limites"><Money0 v={calc.complete?.deductions ?? sum(calc.deductionLines, (l) => l.allowed)} /></Kpi>
        <Kpi label="Base de cálculo estimada" hint={pick ? `Modelo ${calc.best === 'simple' ? 'simplificado' : 'completo'}` : 'Sem regra do ano'}>{pick ? <Money0 v={pick.base} /> : '—'}</Kpi>
        <Kpi label="Imposto estimado" hint={pick?.reduction ? `Após redução de ${money(pick.reduction)}` : undefined}>{pick ? <Money0 v={pick.due} /> : '—'}</Kpi>
        <Kpi label="Imposto retido na fonte" hint="Sobre rendimentos tributáveis"><Money0 v={calc.withheld} /></Kpi>
        <Kpi label={pick && pick.balance < 0 ? 'Saldo estimado a restituir' : 'Saldo estimado a pagar'} tone={pick ? (pick.balance < 0 ? 'text-accent' : pick.balance > 0 ? 'text-danger' : '') : ''}
          hint={calc.validated ? 'Estimativa' : 'Provisório: regra não validada'}>{pick ? <Money0 v={Math.abs(pick.balance)} /> : '—'}</Kpi>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm font-medium">Informações preenchidas</p><span className="text-lg font-semibold">{comp.pct}%</span></div>
          <Progress value={comp.pct / 100} className="mt-2" />
          <ul className="mt-3 space-y-1 text-xs">{comp.checks.map(([l, ok]) => <li key={l} className="flex items-center gap-2">{ok ? <CheckCircle2 className="size-3.5 text-accent" /> : <span className="size-3.5 rounded-full border border-line" />}<span className={ok ? '' : 'text-muted'}>{l}</span></li>)}</ul></Card>
        <Card className="lg:col-span-2"><CardHeader title="Pendências e alertas" subtitle={al.length ? `${al.length} item(ns) para conferir` : 'Nada pendente encontrado'} icon={ShieldAlert} />
          <div className="max-h-72 divide-y divide-line overflow-y-auto">{al.map((a, i) => (
            <button key={i} onClick={() => nav(`${BASE}/${a.tab}`)} className="flex w-full items-start gap-2 px-5 py-2.5 text-left text-sm hover:bg-surface-2/50">
              <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', a.level === 'danger' ? 'bg-danger' : a.level === 'warn' ? 'bg-warn' : 'bg-sky-500')} /><span>{a.text}</span></button>))}
            {!al.length && <p className="px-5 pb-5 text-sm text-muted">Tudo em ordem com os dados cadastrados.</p>}</div></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Rendimentos por categoria" /><div className="px-5 pb-5">{byCat.length ? <><Donut items={byCat} height={180} /><Legend items={byCat} /></> : <Empty />}</div></Card>
        <Card><CardHeader title="Rendimentos ao longo do ano" subtitle="Por mês de recebimento" /><div className="px-3 pb-4">
          {inc.length ? <StackedBars data={monthly} height={230} bars={groups.map((g) => ({ key: g, name: INCOME_GROUPS[g], color: GROUP_COLOR[g] }))} /> : <Empty />}</div></Card>
        <Card><CardHeader title="Despesas dedutíveis" /><div className="px-5 pb-5">{dedCat.length ? <><Donut items={dedCat} height={180} /><Legend items={dedCat} /></> : <Empty />}</div></Card>
        <Card><CardHeader title="Composição do patrimônio" subtitle={`Bens em 31/12/${year} (valores declarados)`} /><div className="px-5 pb-5">{assetCat.length ? <><Donut items={assetCat} height={180} /><Legend items={assetCat} /></> : <Empty />}</div></Card>
      </div>
      <Card><CardHeader title="Comparativo entre anos-calendário" subtitle="Cada ano é calculado só com os próprios lançamentos e regras" />
        {compare.length ? <>
          <div className="px-3"><StackedBars data={compare.map((x) => ({ key: String(x.y), taxable: x.c.taxable }))} height={180} xFormatter={(k) => k} bars={[{ key: 'taxable', name: 'Tributáveis', color: '#f97316' }]} /></div>
          <div className="overflow-x-auto px-5 pb-4"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-2">Ano (exercício)</th><th>Tributáveis</th><th>Isentos</th><th>Deduções</th><th>Imposto estimado</th><th>Patrimônio líquido</th><th>Situação</th></tr></thead>
            <tbody>{compare.map((x) => <tr key={x.y} className="border-t border-line/60"><td className="py-2">{x.y} ({x.y + 1})</td><td><Cents v={x.c.taxable} /></td><td><Cents v={x.c.exempt} /></td>
              <td><Cents v={x.c.complete?.deductions ?? null} /></td><td><Cents v={x.due} /> {!x.c.validated && <Badge tone="warn">provisório</Badge>}</td><td><Cents v={x.net} /></td>
              <td className="text-xs text-muted">{STATUS[d.years.find((s) => s.year === x.y)?.status ?? 'em_preparacao']}</td></tr>)}</tbody></table></div></> : <Empty />}
      </Card>
    </>
  );
}
const STATUS: Record<string, string> = { em_preparacao: 'Em preparação', entregue: 'Entregue', retificada: 'Retificada' };
const Money0 = ({ v }: { v: number }) => <span className="num">{money(v)}</span>;
const Empty = () => <p className="py-8 text-center text-sm text-muted">Sem dados neste ano-calendário.</p>;
const Legend = ({ items }: { items: { name: string; value: number; color: string }[] }) => (
  <div className="mt-3 space-y-1.5 text-xs">{items.map((x) => <div key={x.name} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: x.color }} /><span className="flex-1 truncate">{x.name}</span><span className="num">{money(x.value)}</span></div>)}</div>
);

function ImportModal({ year, initial, onClose }: { year: number; initial: string[]; onClose: () => void }) {
  const action = useAction();
  const [sel, setSel] = useState(new Set(initial));
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Record<string, { created: number; updated: number; skipped: number }> | null>(null);
  const SOURCES: [string, string, string][] = [
    ['receitas', 'Receitas do app', 'Entram como “Não classificado”, agrupadas por descrição, com o valor de cada mês. Transferências, estornos e rendimentos de investimento não entram.'],
    ['investimentos', 'Módulo de investimentos', 'Rendimentos recebidos (dividendos, JCP, FII, juros), posição em 31/12 pelo custo de aquisição e vendas do ano com custo pelo preço médio. Aportes e valorização não realizada não são rendimento.'],
    ['contas', 'Saldos das contas', 'Saldo em 31/12 do ano anterior e do ano, como bens (contas, poupança, dinheiro).'],
  ];
  const run = async () => {
    setBusy(true);
    try { setReport(await action('POST', `/tax/import/${year}`, { sources: [...sel] })); }
    catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Importar do app para ${year}`} subtitle="Nada é alterado nos dados financeiros originais. Itens já importados não são duplicados." size="lg"
      footer={report ? <Button variant="primary" onClick={onClose}>Fechar</Button> : <><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" icon={Import} loading={busy} disabled={!sel.size} onClick={run}>Importar</Button></>}>
      {!report ? <div className="space-y-2">{SOURCES.map(([k, l, h]) => (
        <label key={k} className={cn('flex cursor-pointer gap-3 rounded-xl border p-3', sel.has(k) ? 'border-accent bg-accent-soft/40' : 'border-line')}>
          <input type="checkbox" className="mt-1" checked={sel.has(k)} onChange={(e) => { const s = new Set(sel); if (e.target.checked) s.add(k); else s.delete(k); setSel(s); }} />
          <span><span className="block text-sm font-medium">{l}</span><span className="text-xs text-muted">{h}</span></span></label>))}
        <Note>Itens importados ficam marcados “a revisar” até você conferir. Rendimentos ainda não revisados são atualizados numa nova importação; os revisados não são tocados.</Note></div>
        : <div className="space-y-2 text-sm">{Object.keys(report).length ? Object.entries(report).map(([k, r]) => (
          <div key={k} className="flex justify-between rounded-xl bg-surface-2 px-3 py-2"><span>{SOURCES.find((s) => s[0] === k)?.[1]}</span><span className="text-muted">{r.created} novo(s) · {r.updated} atualizado(s) · {r.skipped} já existente(s)</span></div>))
          : <p className="text-muted">Nada encontrado para {year}.</p>}</div>}
    </Modal>
  );
}

function IncomeSection({ v }: { v: V }) {
  const { d, year } = v;
  const action = useAction();
  const [imp, setImp] = useState(false);
  const [group, setGroup] = useState<'' | IncomeGroup>('');
  const [q, setQ] = useState('');
  const all = forYear(d.income, year);
  const rows = all.filter((i) => (!group || incomeGroup(i.category) === group) && (!q || `${i.description} ${i.payer}`.toLowerCase().includes(q.toLowerCase())));
  const dup = duplicates(all, incomeKey);
  const review = (r: TaxIncome) => action('PUT', `/tax/income/${r.id}`, { ...rowBody('income', r as never), reviewed: 1 }, 'Marcado como revisado').catch((e) => toast(e.message, 'error'));
  const pendingImports = all.filter((i) => i.category === 'nao_classificado' && !i.reviewed && i.origin).length;
  const clearPending = async () => {
    if (!await confirm({ title: `Remover ${pendingImports} importado(s) não classificado(s)?`, message: 'Saem só do Imposto de Renda (as receitas do app continuam). Use quando forem reembolsos, transferências de terceiros ou outros valores que não são rendimento. Uma nova importação os traria de volta.', confirmLabel: 'Remover', danger: true })) return;
    const r = await action<{ removed: number }>('DELETE', `/tax/unclassified/${year}`);
    toast(`${r.removed} removido(s)`);
  };
  const cols: Col<TaxIncome>[] = [
    { label: 'Natureza', render: (r) => <Badge tone={groupTone[incomeGroup(r.category)]}>{INCOME_CATS[r.category]?.label ?? r.category}</Badge> },
    { label: 'Descrição', render: (r) => <div className="min-w-48"><p>{r.description}</p><p className="text-xs text-muted">{r.payer || 'fonte não informada'}{r.origin && ' · importado'}</p>
      {!r.reviewed && <button onClick={() => review(r)} className="mt-1 text-xs text-warn underline-offset-2 hover:underline">A revisar — marcar como conferido</button>}
      {dup.has(r.id) && <p className="text-xs text-warn">Possível duplicidade</p>}</div> },
    { label: 'CPF/CNPJ', render: (r) => <Doc v={r.payer_doc} /> },
    { label: 'Data', render: (r) => <DateCell v={r.date} /> },
    { label: 'Bruto', className: 'text-right', render: (r) => <Cents v={r.gross} /> },
    { label: 'Retido', className: 'text-right', render: (r) => <Cents v={r.tax_withheld} /> },
    { label: 'Líquido', className: 'text-right', render: (r) => <Cents v={r.gross - r.tax_withheld} /> },
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{(Object.keys(INCOME_GROUPS) as IncomeGroup[]).map((g) => (
        <button key={g} onClick={() => setGroup(group === g ? '' : g)} className="text-left"><Kpi label={INCOME_GROUPS[g]} hint={`${all.filter((i) => incomeGroup(i.category) === g).length} lançamento(s)`}
          tone={group === g ? 'text-accent' : ''}><Money0 v={sum(all.filter((i) => incomeGroup(i.category) === g), (i) => i.gross)} /></Kpi></button>))}</div>
      <Card>
        <CardHeader title={`Rendimentos de ${year}`} subtitle="Classifique cada um pela natureza tributária do informe. Movimentações entre contas, aportes e estornos não são rendimentos."
          action={<div className="flex flex-wrap gap-2"><Button icon={Download} size="sm" onClick={() => csv('income', d, year, 'rendimentos')}>CSV</Button>
            {pendingImports > 0 && <Button icon={Trash2} size="sm" variant="ghost" onClick={() => clearPending().catch((e) => toast(e.message, 'error'))}>Remover {pendingImports} não classificados</Button>}
            <Button icon={Import} size="sm" onClick={() => setImp(true)}>Importar do app</Button><Button icon={Plus} size="sm" variant="primary" onClick={() => v.edit('income')}>Novo</Button></div>} />
        <div className="flex flex-wrap gap-2 px-5 pb-3"><Input className="h-9 max-w-xs" placeholder="Buscar descrição ou fonte" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className="h-9 w-56" value={group} onChange={(e) => setGroup(e.target.value as IncomeGroup | '')}><option value="">Todos os grupos</option>{Object.entries(INCOME_GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        <EntityTable entity="income" rows={rows} cols={cols} onEdit={(r) => v.edit('income', r)} docs={v.docs('income')} dupes={dup}
          empty={<EmptyState icon={Landmark} title="Nenhum rendimento neste ano" text="Cadastre pelo informe de rendimentos ou importe as receitas e investimentos do app."
            action={<Button icon={Import} onClick={() => setImp(true)}>Importar do app</Button>} />} />
      </Card>
      {imp && <ImportModal year={year} initial={['receitas', 'investimentos']} onClose={() => setImp(false)} />}
    </>
  );
}

type Suggestion = { tx_id: number; date: string; description: string; category_name: string; amount: number; suggestion: string | null; warning: string };
function SuggestModal({ year, onClose }: { year: number; onClose: () => void }) {
  const action = useAction();
  const q = useQuery({ queryKey: ['tax-suggest', year], queryFn: () => api<Suggestion[]>('GET', `/tax/suggest/${year}`) });
  const [pick, setPick] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data) setPick(Object.fromEntries(q.data.filter((s) => s.suggestion && s.suggestion !== 'informativa').map((s) => [s.tx_id, s.suggestion!]))); }, [q.data]);
  const save = async () => {
    setBusy(true);
    try { const r = await action<{ created: number }>('POST', '/tax/deductions/from-expenses', { year, items: Object.entries(pick).map(([id, category]) => ({ tx_id: Number(id), category })) }); toast(`${r.created} despesa(s) adicionada(s)`); onClose(); }
    catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Despesas potencialmente dedutíveis" subtitle={`Encontradas nas despesas de ${year} pelo nome/categoria. Nada é adicionado sem sua escolha.`} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} disabled={!Object.keys(pick).length} onClick={save}>Adicionar {Object.keys(pick).length || ''}</Button></>}>
      {q.isLoading ? <p className="text-sm text-muted">Procurando…</p> : !q.data?.length ? <p className="text-sm text-muted">Nenhuma despesa de saúde ou educação encontrada (ou todas já foram adicionadas).</p> : (
        <div className="space-y-2">{q.data.map((s) => (
          <div key={s.tx_id} className={cn('rounded-xl border p-3 text-sm', pick[s.tx_id] ? 'border-accent' : 'border-line')}>
            <div className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" checked={!!pick[s.tx_id]} onChange={(e) => { const p = { ...pick }; if (e.target.checked) p[s.tx_id] = s.suggestion ?? 'medica'; else delete p[s.tx_id]; setPick(p); }} />
              <div className="min-w-0 flex-1"><p className="truncate">{s.description}</p><p className="text-xs text-muted">{fmtDate(s.date)} · {s.category_name || 'sem categoria'}</p>
                {s.warning && <p className="mt-1 text-xs text-warn">{s.warning}</p>}</div>
              <span className="num">{money(s.amount)}</span>
            </div>
            {pick[s.tx_id] && <Select className="mt-2 h-9" value={pick[s.tx_id]} onChange={(e) => setPick({ ...pick, [s.tx_id]: e.target.value })}>{Object.entries(DEDUCTION_CATS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</Select>}
          </div>))}</div>)}
    </Modal>
  );
}
function DeductionsSection({ v }: { v: V }) {
  const { d, year, calc } = v;
  const [sug, setSug] = useState(false);
  const rows = forYear(d.deductions, year);
  const dup = duplicates(rows, deductionKey);
  const deps = forYear(d.dependents, year);
  const cols: Col<TaxDeduction>[] = [
    { label: 'Tipo', render: (r) => <Badge tone={r.category === 'informativa' ? 'muted' : 'accent'}>{DEDUCTION_CATS[r.category]?.label ?? r.category}</Badge> },
    { label: 'Descrição', render: (r) => <div className="min-w-48"><p>{r.description}</p><p className="text-xs text-muted">{r.beneficiary || 'Titular'}{r.provider && ` · ${r.provider}`}{r.origin && ' · importado'}</p>{dup.has(r.id) && <p className="text-xs text-warn">Possível duplicidade</p>}</div> },
    { label: 'CPF/CNPJ', render: (r) => <Doc v={r.provider_doc} /> },
    { label: 'Data', render: (r) => <DateCell v={r.date} /> },
    { label: 'Valor', className: 'text-right', render: (r) => <Cents v={r.amount} /> },
  ];
  const depCols: Col<TaxDependent>[] = [
    { label: 'Nome', render: (r) => r.name }, { label: 'CPF', render: (r) => (r.cpf ? <span className="num text-xs text-muted">{maskDoc(r.cpf)}</span> : <span className="text-xs text-danger">obrigatório</span>) },
    { label: 'Parentesco', render: (r) => <span className="text-muted">{r.relationship || '—'}</span> },
  ];
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Deduções consideradas" subtitle={calc.cfg ? 'Já com os limites legais do ano' : 'Sem regra do ano: limites não aplicados'} />
          <div className="divide-y divide-line px-5 pb-4 text-sm">{calc.deductionLines.map((l) => (
            <div key={l.key} className="flex items-center gap-3 py-2"><div className="flex-1"><p>{l.label}</p><p className="text-xs text-muted">{l.note}</p></div>
              <div className="text-right"><Cents v={l.allowed} />{l.allowed !== l.informed && <p className="text-xs text-muted">informado {money(l.informed)}</p>}</div></div>))}
            {!calc.deductionLines.length && <p className="py-4 text-muted">Nenhuma dedução cadastrada.</p>}</div></Card>
        <Card><CardHeader title="Dependentes" subtitle={calc.cfg ? `Dedução de ${money(calc.cfg.deductions.dependent)} por dependente` : undefined}
          action={<Button size="sm" icon={Plus} onClick={() => v.edit('dependents')}>Novo</Button>} />
          <EntityTable entity="dependents" rows={deps} cols={depCols} onEdit={(r) => v.edit('dependents', r)} empty="Nenhum dependente neste ano." /></Card>
      </div>
      <Note>Nem toda despesa médica, educacional ou financeira é dedutível. Farmácia, cursos livres, idiomas, material escolar, academia e VGBL não deduzem. Use “Apenas informativa” para registrar sem deduzir.</Note>
      <Card>
        <CardHeader title={`Despesas de ${year}`} action={<div className="flex flex-wrap gap-2"><Button icon={Download} size="sm" onClick={() => csv('deductions', d, year, 'deducoes')}>CSV</Button>
          <Button icon={Sparkles} size="sm" onClick={() => setSug(true)}>Buscar nas despesas</Button><Button icon={Plus} size="sm" variant="primary" onClick={() => v.edit('deductions')}>Nova</Button></div>} />
        <EntityTable entity="deductions" rows={rows} cols={cols} onEdit={(r) => v.edit('deductions', r)} docs={v.docs('deduction')} dupes={dup}
          empty={<EmptyState icon={FileText} title="Nenhuma despesa dedutível" text="Cadastre despesas médicas, educação, previdência… ou busque nas despesas do app." action={<Button icon={Sparkles} onClick={() => setSug(true)}>Buscar nas despesas</Button>} />} />
      </Card>
      {sug && <SuggestModal year={year} onClose={() => setSug(false)} />}
    </>
  );
}

function AssetsSection({ v }: { v: V }) {
  const { d, year } = v;
  const [imp, setImp] = useState(false);
  const w = wealth(d, year);
  const rows = forYear(d.assets, year);
  const cols: Col<TaxAsset>[] = [
    { label: 'Código', render: (r) => <span className={cn('num text-xs', !r.code && 'text-warn')}>{r.code || 'sem código'}</span> },
    { label: 'Discriminação', render: (r) => <div className="min-w-56"><p className="line-clamp-2">{r.description}</p><p className="text-xs text-muted">{ASSET_CATS[r.category]?.label}{r.location && ` · ${r.location}`}{r.origin && ' · importado'}</p></div> },
    { label: `31/12/${year - 1}`, className: 'text-right', render: (r) => <Cents v={r.prev_value} /> },
    { label: `31/12/${year}`, className: 'text-right', render: (r) => (r.curr_value == null && !r.disposal ? <span className="text-xs text-warn">informar</span> : <Cents v={r.curr_value} />) },
    { label: 'Situação', render: (r) => (r.disposal ? <Badge tone="warn">{r.disposal === 'vendido' ? 'Vendido' : 'Baixado'}</Badge> : !r.prev_value && (r.curr_value ?? 0) > 0 ? <Badge tone="info">Adquirido</Badge> : null) },
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Patrimônio inicial" hint="Bens − dívidas"><Money0 v={w.prevNet} /></Kpi>
        <Kpi label="Patrimônio final"><Money0 v={w.currNet} /></Kpi>
        <Kpi label="Variação patrimonial" tone={w.variation >= 0 ? 'text-accent' : 'text-danger'}><Money0 v={w.variation} /></Kpi>
        <Kpi label="Bens adquiridos" hint={`${w.acquired.n} bem(ns)`}><Money0 v={w.acquired.value} /></Kpi>
        <Kpi label="Bens vendidos" hint={`${w.sold.n} bem(ns)`}><Money0 v={w.sold.value} /></Kpi>
        <Kpi label="Bens baixados" hint={`${w.written.n} bem(ns)`}><Money0 v={w.written.value} /></Kpi>
      </div>
      <Note>O valor declarado não é o de mercado: imóveis, veículos e ações ficam pelo custo de aquisição (mais benfeitorias). Contas e aplicações pelo saldo do informe. O app nunca usa a cotação atual aqui.</Note>
      <Card><CardHeader title={`Bens e direitos em ${year}`} action={<div className="flex flex-wrap gap-2"><Button icon={Download} size="sm" onClick={() => csv('assets', d, year, 'bens')}>CSV</Button>
        <Button icon={Import} size="sm" onClick={() => setImp(true)}>Importar contas e investimentos</Button><Button icon={Plus} size="sm" variant="primary" onClick={() => v.edit('assets')}>Novo</Button></div>} />
        <EntityTable entity="assets" rows={rows} cols={cols} onEdit={(r) => v.edit('assets', r)} docs={v.docs('asset')}
          empty={<EmptyState icon={Landmark} title="Nenhum bem cadastrado" text="Importe contas e investimentos do app ou cadastre imóveis, veículos e outros bens." action={<Button icon={Import} onClick={() => setImp(true)}>Importar</Button>} />} /></Card>
      {imp && <ImportModal year={year} initial={['contas', 'investimentos']} onClose={() => setImp(false)} />}
    </>
  );
}
function LiabilitiesSection({ v }: { v: V }) {
  const { d, year } = v;
  const rows = forYear(d.liabilities, year);
  const cols: Col<TaxLiability>[] = [
    { label: 'Tipo', render: (r) => <Badge>{LIABILITY_CATS[r.category]}</Badge> },
    { label: 'Credor', render: (r) => <div><p>{r.creditor || '—'}</p><Doc v={r.doc} /></div> },
    { label: 'Discriminação', render: (r) => <p className="line-clamp-2 min-w-48">{r.description}</p> },
    { label: `Saldo 31/12/${year - 1}`, className: 'text-right', render: (r) => <Cents v={r.prev_balance} /> },
    { label: `Saldo 31/12/${year}`, className: 'text-right', render: (r) => (r.curr_balance == null ? <span className="text-xs text-warn">informar</span> : <Cents v={r.curr_balance} />) },
    { label: 'Pago no ano', className: 'text-right', render: (r) => <Cents v={r.payments} /> },
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label={`Dívidas em 31/12/${year - 1}`}><Money0 v={sum(rows, (r) => r.prev_balance)} /></Kpi>
        <Kpi label={`Dívidas em 31/12/${year}`}><Money0 v={sum(rows, (r) => r.curr_balance)} /></Kpi>
        <Kpi label="Pagamentos no ano"><Money0 v={sum(rows, (r) => r.payments)} /></Kpi>
      </div>
      <Note>Informe o saldo devedor em 31/12 (do extrato/informe do credor), não a soma das parcelas pagas. Financiamentos de imóvel/veículo também aparecem no bem; confira no manual da Receita as dívidas que não precisam ser informadas.</Note>
      <Card><CardHeader title={`Dívidas e ônus reais em ${year}`} action={<div className="flex gap-2"><Button icon={Download} size="sm" onClick={() => csv('liabilities', d, year, 'dividas')}>CSV</Button><Button icon={Plus} size="sm" variant="primary" onClick={() => v.edit('liabilities')}>Nova</Button></div>} />
        <EntityTable entity="liabilities" rows={rows} cols={cols} onEdit={(r) => v.edit('liabilities', r)} docs={v.docs('liability')} empty="Nenhuma dívida neste ano." /></Card>
    </>
  );
}

function GainsSection({ v }: { v: V }) {
  const { d, year, calc } = v;
  const [imp, setImp] = useState(false);
  const rows = forYear(d.gains, year);
  const rep = gainsReport(d, year, calc.cfg);
  const invIncome = forYear(d.income, year).filter((i) => i.origin === 'inv_income');
  const cols: Col<TaxGain>[] = [
    { label: 'Ativo', render: (r) => <Badge>{GAIN_CATS[r.category]}</Badge> },
    { label: 'Descrição', render: (r) => <div className="min-w-48"><p>{r.description}</p><p className="text-xs text-muted">{r.acquisition_date ? `adquirido ${fmtDate(r.acquisition_date)}` : 'aquisição não informada'}{r.origin && ' · importado'}</p></div> },
    { label: 'Venda', render: (r) => <DateCell v={r.sale_date} /> },
    { label: 'Custo', className: 'text-right', render: (r) => (r.cost == null ? <Badge tone="warn">pendente</Badge> : <Cents v={r.cost} />) },
    { label: 'Valor de venda', className: 'text-right', render: (r) => <Cents v={r.sale_value} /> },
    { label: 'Taxas', className: 'text-right', render: (r) => <Cents v={r.fees} /> },
    { label: 'Resultado', className: 'text-right', render: (r) => { const g = gainResult(r); return g == null ? <span className="text-muted">—</span> : <span className={cn('num', g >= 0 ? 'text-accent' : 'text-danger')}>{money(g)}</span>; } },
  ];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Operações no ano"><span>{rows.length}</span></Kpi>
        <Kpi label="Imposto apurado (estimado)" hint={calc.cfg ? undefined : 'Sem regra do ano'}><Money0 v={rep.tax} /></Kpi>
        <Kpi label="Imposto retido/recolhido"><Money0 v={rep.paid} /></Kpi>
        <Kpi label="Pendentes de apuração" tone={rep.pending.length ? 'text-warn' : ''}><span>{rep.pending.length}</span></Kpi>
      </div>
      <Note>Só vendas realizadas entram. Valorização não realizada, aportes e transferências entre contas próprias não são rendimento nem ganho. Day trade e prejuízos de anos anteriores não são calculados — registre nas observações e confira no programa da Receita/GCAP.</Note>
      <Card><CardHeader title={`Operações de ${year}`} action={<div className="flex flex-wrap gap-2"><Button icon={Download} size="sm" onClick={() => csv('gains', d, year, 'operacoes')}>CSV</Button>
        <Button icon={Import} size="sm" onClick={() => setImp(true)}>Importar investimentos</Button><Button icon={Plus} size="sm" variant="primary" onClick={() => v.edit('gains')}>Nova</Button></div>} />
        <EntityTable entity="gains" rows={rows} cols={cols} onEdit={(r) => v.edit('gains', r)} docs={v.docs('gain')} empty="Nenhuma venda registrada neste ano." /></Card>
      <Card><CardHeader title="Apuração mensal" subtitle={calc.cfg ? 'Pelas regras cadastradas do ano; isenções e compensações só onde a regra existe' : NOT_VALIDATED} />
        {rep.months.length ? <div className="overflow-x-auto px-5 pb-4"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-2">Mês</th><th>Grupo</th><th className="text-right">Vendas</th><th className="text-right">Resultado</th><th className="text-right">Isento</th><th className="text-right">Prejuízo compensado</th><th className="text-right">Base</th><th className="text-right">Alíquota</th><th className="text-right">Imposto</th><th className="text-right">Pago</th></tr></thead>
          <tbody>{rep.months.map((m) => <tr key={m.month + m.pool} className="border-t border-line/60"><td className="py-2">{monthLabel(m.month, true)}</td><td>{m.label}</td><td className="text-right"><Cents v={m.sales} /></td>
            <td className="text-right"><Cents v={m.result} /></td><td className="text-right"><Cents v={m.exemptGain} /></td><td className="text-right"><Cents v={m.lossUsed} /></td><td className="text-right"><Cents v={m.taxable} /></td>
            <td className="text-right">{String(m.rate).replace('.', ',')}%</td><td className="text-right font-medium"><Cents v={m.tax} /></td><td className="text-right"><Cents v={m.paid} /></td></tr>)}</tbody></table>
          {Object.entries(rep.lossCarried).filter(([, x]) => x > 0).map(([p, x]) => <p key={p} className="mt-2 text-xs text-muted">Prejuízo a compensar ao fim do ano ({p === 'comum' ? 'operações comuns' : GAIN_CATS[p] ?? p}): {money(x)}</p>)}</div>
          : <p className="px-5 pb-5 text-sm text-muted">Sem operações apuráveis.</p>}
        {rep.pending.length > 0 && <div className="border-t border-line px-5 py-3 text-xs text-warn">Pendente de apuração: {rep.pending.map((g) => g.description).join('; ')}. Sem regra validada para a categoria ou sem custo informado.</div>}
      </Card>
      <Card><CardHeader title="Rendimentos vindos dos investimentos" subtitle="Importados para Rendimentos (dividendos, JCP, FII, juros) — confira a classificação lá" />
        <div className="divide-y divide-line px-5 pb-4 text-sm">{invIncome.map((i) => <div key={i.id} className="flex items-center gap-2 py-2"><span className="flex-1">{i.description}</span><Badge tone={groupTone[incomeGroup(i.category)]}>{INCOME_CATS[i.category]?.label}</Badge><Cents v={i.gross} /></div>)}
          {!invIncome.length && <p className="py-3 text-muted">Nenhum. Use “Importar investimentos”.</p>}</div></Card>
      {imp && <ImportModal year={year} initial={['investimentos']} onClose={() => setImp(false)} />}
    </>
  );
}

const readFile = (f: File) => new Promise<{ name: string; mime: string; data: string }>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok({ name: f.name, mime: f.type, data: String(r.result).split(',')[1] ?? '' });
  r.onerror = () => fail(new Error('Não foi possível ler o arquivo'));
  r.readAsDataURL(f);
});
function linkOptions(d: TaxData, year: number): [string, string][] {
  const o: [string, string][] = [];
  for (const i of forYear(d.income, year)) o.push([`income:${i.id}`, `Rendimento · ${i.description}`]);
  for (const x of forYear(d.deductions, year)) o.push([`deduction:${x.id}`, `Despesa · ${x.description} (${money(x.amount)})`]);
  for (const x of forYear(d.assets, year)) o.push([`asset:${x.id}`, `Bem · ${x.description.slice(0, 60)}`]);
  for (const x of forYear(d.liabilities, year)) o.push([`liability:${x.id}`, `Dívida · ${x.description.slice(0, 60)}`]);
  for (const x of forYear(d.gains, year)) o.push([`gain:${x.id}`, `Operação · ${x.description}`]);
  return o;
}
function DocModal({ v, doc, onClose }: { v: V; doc: TaxDocument | null; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({ kind: doc?.kind ?? 'informe_rend', name: doc?.name ?? '', link: doc?.link_type ? `${doc.link_type}:${doc.link_id}` : '', notes: doc?.notes ?? '' }), doc?.id ?? 'new');
  const [file, setFile] = useState<File | null>(null);
  const save = () => submit(async () => {
    const [lt, li] = form.link ? form.link.split(':') : [null, null];
    const body = { year: v.year, kind: form.kind, name: form.name || file?.name || '', link_type: lt, link_id: li ? Number(li) : null, notes: form.notes, ...(file ? { file: await readFile(file) } : {}) };
    if (doc) await action('PUT', `/tax/documents/${doc.id}`, body, 'Documento salvo'); else await action('POST', '/tax/documents', body, 'Documento salvo');
    onClose();
  });
  return (
    <Modal open onClose={onClose} title={doc ? 'Editar documento' : 'Novo documento'} subtitle="Sem arquivo, fica como pendente. PDF, PNG ou JPEG até 15 MB, guardado só no seu computador."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Tipo"><Select value={form.kind} onChange={(e) => set('kind', e.target.value)}>{Object.entries(DOC_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Nome"><Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Informe de rendimentos — Empresa X" /></Field>
        <Field label="Relacionado a"><Select value={form.link} onChange={(e) => set('link', e.target.value)}><option value="">Nenhum lançamento</option>{linkOptions(v.d, v.year).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label={doc?.file_name ? `Arquivo atual: ${doc.file_name} (escolha outro para substituir)` : 'Arquivo'}><Input type="file" accept="application/pdf,image/png,image/jpeg" className="py-2" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Observações"><Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2} /></Field>
        <Note>O app não lê nem interpreta o conteúdo dos documentos; ele só os guarda e organiza.</Note>
      </div>
      <FormError error={error} />
    </Modal>
  );
}
function DocumentsSection({ v }: { v: V }) {
  const { d, year } = v;
  const action = useAction();
  const [edit, setEdit] = useState<TaxDocument | null | 'new'>(null);
  const [onlyPending, setOnlyPending] = useState(false);
  const docs = forYear(d.documents, year).filter((x) => !onlyPending || !x.file_name);
  const labelOf = new Map(linkOptions(d, year));
  const needed = [
    ...forYear(d.documents, year).filter((x) => !x.file_name).map((x) => [DOC_KINDS[x.kind], x.name, 'Documento pendente']),
    ...forYear(d.deductions, year).filter((x) => x.category !== 'informativa' && !v.docs('deduction').has(x.id)).map((x) => ['Comprovante', `${x.description} (${money(x.amount)})`, 'Despesa sem comprovante']),
    ...forYear(d.income, year).filter((x) => incomeGroup(x.category) !== 'pendente' && !v.docs('income').has(x.id)).map((x) => ['Informe de rendimentos', `${x.payer || x.description}`, 'Rendimento sem informe anexado']),
    ...forYear(d.assets, year).filter((x) => ['imovel', 'veiculo'].includes(x.category) && !v.docs('asset').has(x.id)).map((x) => ['Documento do bem', x.description.slice(0, 80), 'Bem sem documento']),
  ];
  const remove = async (x: TaxDocument) => { if (await confirm({ title: 'Excluir documento?', message: 'O arquivo guardado no app será apagado.', confirmLabel: 'Excluir', danger: true })) await action('DELETE', `/tax/documents/${x.id}`, undefined, 'Documento excluído'); };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Documentos guardados"><span>{forYear(d.documents, year).filter((x) => x.file_name).length}</span></Kpi>
        <Kpi label="Pendentes (sem arquivo)"><span>{forYear(d.documents, year).filter((x) => !x.file_name).length}</span></Kpi>
        <Kpi label="Itens que pedem documento" tone={needed.length ? 'text-warn' : ''}><span>{needed.length}</span></Kpi>
      </div>
      <Card><CardHeader title={`Documentos de ${year}`} action={<div className="flex flex-wrap gap-2">
        <Button size="sm" variant={onlyPending ? 'secondary' : 'ghost'} onClick={() => setOnlyPending(!onlyPending)}>Só pendentes</Button>
        <Button size="sm" icon={Download} onClick={() => downloadFile(`ir-${year}-documentos-necessarios.csv`, toCSV([['Tipo', 'Item', 'Motivo'], ...needed]))}>Lista do que falta (CSV)</Button>
        <Button size="sm" icon={Upload} variant="primary" onClick={() => setEdit('new')}>Novo</Button></div>} />
        <div className="divide-y divide-line">{docs.map((x) => (
          <div key={x.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <FileText className={cn('size-4 shrink-0', x.file_name ? 'text-accent' : 'text-muted')} />
            <div className="min-w-0 flex-1"><p className="truncate">{x.name}</p><p className="truncate text-xs text-muted">{DOC_KINDS[x.kind]}{x.link_type && ` · ${labelOf.get(`${x.link_type}:${x.link_id}`) ?? 'lançamento'}`}{x.file_name && ` · ${x.file_name} (${Math.ceil((x.size ?? 0) / 1024)} KB)`}</p></div>
            {!x.file_name && <Badge tone="warn">pendente</Badge>}
            {x.file_name && <IconButton icon={Eye} label="Abrir" onClick={() => window.open(`/api/tax/documents/${x.id}/file`, '_blank', 'noopener')} />}
            <IconButton icon={Upload} label="Editar / anexar" onClick={() => setEdit(x)} /><IconButton icon={Trash2} label="Excluir" onClick={() => remove(x)} />
          </div>))}
          {!docs.length && <EmptyState icon={FileText} title="Nenhum documento" text="Guarde informes, recibos médicos e comprovantes, ligados aos lançamentos." action={<Button icon={Upload} onClick={() => setEdit('new')}>Adicionar</Button>} />}</div></Card>
      {needed.length > 0 && <Card><CardHeader title="O que ainda falta" subtitle="Gerado a partir dos lançamentos do ano" />
        <div className="max-h-72 divide-y divide-line overflow-y-auto px-5 pb-3 text-sm">{needed.map((n, i) => <div key={i} className="flex gap-2 py-1.5"><span className="w-44 shrink-0 text-muted">{n[0]}</span><span className="flex-1 truncate">{n[1]}</span><span className="text-xs text-warn">{n[2]}</span></div>)}</div></Card>}
      {edit && <DocModal v={v} doc={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ModelCard({ title, m, best, simple, calc }: { title: string; m: NonNullable<Calc['complete']>; best: boolean; simple?: boolean; calc: Calc }) {
  const L = ({ l, v, strong }: { l: string; v: number; strong?: boolean }) => <div className={cn('flex justify-between gap-3 py-1.5', strong && 'font-semibold')}><span className={strong ? '' : 'text-muted'}>{l}</span><span className="num">{money(v)}</span></div>;
  return (
    <Card className={cn('p-5', best && 'ring-1 ring-accent')}>
      <div className="mb-2 flex items-center justify-between"><p className="font-medium">{title}</p>{best && <Badge tone="accent">Menor imposto estimado</Badge>}</div>
      <div className="divide-y divide-line text-sm">
        <L l="Rendimentos tributáveis" v={calc.taxable} />
        <L l={simple ? `Desconto simplificado (${calc.cfg!.simplified.rate}%, limite ${money(calc.cfg!.simplified.cap)})` : 'Deduções permitidas'} v={m.deductions} />
        <L l="Base de cálculo" v={m.base} />
        <L l="Imposto pela tabela" v={m.tax} />
        {m.reduction > 0 && <L l="Redução prevista na regra do ano" v={-m.reduction} />}
        <L l="Imposto devido" v={m.due} />
        <L l="Imposto retido/pago" v={m.withheld} />
        <L l={m.balance < 0 ? 'A restituir (estimado)' : 'A pagar (estimado)'} v={Math.abs(m.balance)} strong />
      </div>
    </Card>
  );
}
function CalcSection({ v }: { v: V }) {
  const { d, year, calc } = v;
  const action = useAction();
  const nav = useNavigate();
  const gains = gainsReport(d, year, calc.cfg);
  if (!calc.cfg || !calc.complete || !calc.simple) return <Card><EmptyState icon={AlertTriangle} title={`Sem regras tributárias para ${year}`} text="Cadastre a tabela do ano em Configurações tributárias para calcular." action={<Button onClick={() => nav(`${BASE}/configuracoes`)}>Abrir configurações</Button>} /></Card>;
  return (
    <>
      <RuleBanner calc={calc} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ModelCard title="Deduções legais (completo)" m={calc.complete} best={calc.best === 'complete'} calc={calc} />
        <ModelCard title="Desconto simplificado" m={calc.simple} best={calc.best === 'simple'} simple calc={calc} />
      </div>
      <p className="text-xs text-muted">A comparação considera só os dados cadastrados neste ano. {calc.unclassified > 0 && <span className="text-warn">Há {money(calc.unclassified)} em rendimentos sem classificação fora do cálculo.</span>}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Deduções do modelo completo" />
          <div className="overflow-x-auto px-5 pb-4"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-2">Dedução</th><th className="text-right">Informado</th><th className="text-right">Considerado</th></tr></thead>
            <tbody>{calc.deductionLines.map((l) => <tr key={l.key} className="border-t border-line/60"><td className="py-2">{l.label}<p className="text-xs text-muted">{l.note}</p></td><td className="text-right"><Cents v={l.informed} /></td><td className="text-right"><Cents v={l.allowed} /></td></tr>)}</tbody></table>
            {!calc.deductionLines.length && <p className="py-3 text-sm text-muted">Nenhuma dedução cadastrada.</p>}</div></Card>
        <Card><CardHeader title="Outras apurações" />
          <div className="divide-y divide-line px-5 pb-4 text-sm">
            <div className="flex justify-between py-2"><span className="text-muted">Ganho de capital/renda variável (estimado)</span><Cents v={gains.tax} /></div>
            <div className="flex justify-between py-2"><span className="text-muted">Imposto já recolhido nessas operações</span><Cents v={gains.paid} /></div>
            <div className="flex justify-between py-2"><span className="text-muted">Operações pendentes de apuração</span><span>{gains.pending.length}</span></div>
            <div className="flex justify-between py-2"><span className="text-muted">Rendimentos isentos</span><Cents v={calc.exempt} /></div>
            <div className="flex justify-between py-2"><span className="text-muted">Tributação exclusiva (retido {money(calc.exclusiveWithheld)})</span><Cents v={calc.exclusive} /></div>
            {calc.cfg.obligation && <p className="pt-2 text-xs text-muted">Obrigatoriedade pela regra do ano: tributáveis acima de {money(calc.cfg.obligation.taxable)}, isentos/exclusivos acima de {money(calc.cfg.obligation.exemptExclusive)} ou bens acima de {money(calc.cfg.obligation.assets)} (entre outros critérios).</p>}
          </div></Card>
      </div>
      <Card><CardHeader title="Histórico de apurações" subtitle="Fotografias salvas para comparar depois, por exercício"
        action={<Button size="sm" icon={Save} variant="primary" onClick={() => action('POST', `/tax/calculations/${year}`, undefined, 'Apuração salva').catch((e) => toast(e.message, 'error'))}>Salvar apuração de {year}</Button>} />
        <div className="overflow-x-auto px-5 pb-4"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted"><th className="py-2">Exercício</th><th>Salva em</th><th>Modelo</th><th className="text-right">Tributáveis</th><th className="text-right">Imposto</th><th className="text-right">Saldo</th><th>Regras</th><th /></tr></thead>
          <tbody>{d.calculations.map((h) => { const r = JSON.parse(h.result) as { taxable: number; due: number; balance: number }; return (
            <tr key={h.id} className="border-t border-line/60"><td className="py-2">{h.year + 1} (ano {h.year})</td><td className="text-muted">{fmtDate(h.created_at.slice(0, 10))}</td><td>{h.model === 'simple' ? 'Simplificado' : 'Completo'}</td>
              <td className="text-right"><Cents v={r.taxable} /></td><td className="text-right"><Cents v={r.due} /></td><td className={cn('text-right', r.balance < 0 ? 'text-accent' : 'text-danger')}>{r.balance < 0 ? 'restituir ' : 'pagar '}<Cents v={Math.abs(r.balance)} /></td>
              <td>{h.rules_status === 'validada' ? <Badge tone="accent">validadas</Badge> : <Badge tone="warn">provisórias</Badge>}</td>
              <td className="text-right"><IconButton icon={Trash2} label="Excluir" onClick={async () => { if (await confirm({ title: 'Excluir apuração salva?', message: 'Só a fotografia é removida.', confirmLabel: 'Excluir', danger: true })) await action('DELETE', `/tax/calculations/${h.id}`); }} /></td></tr>); })}</tbody></table>
          {!d.calculations.length && <p className="py-3 text-sm text-muted">Nenhuma apuração salva.</p>}</div></Card>
    </>
  );
}

function ReviewTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  const right = (i: number) => i >= head.length - 2 && i > 0;
  return (
    <table className="w-full text-xs"><thead><tr className="text-left text-muted">{head.map((h, i) => <th key={h} className={cn('py-1 pr-2 font-medium', right(i) && 'text-right')}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line/60">{r.map((c, j) => <td key={j} className={cn('py-1 pr-2 align-top', right(j) && 'text-right')}>{c}</td>)}</tr>)}</tbody></table>
  );
}
function ReviewSection({ v }: { v: V }) {
  const { d, year, calc } = v;
  const [summaryOnly, setSummaryOnly] = useState(false);
  const al = buildAlerts(d, year, calc), comp = completeness(d, year, calc);
  useEffect(() => { const h = () => setSummaryOnly(false); window.addEventListener('afterprint', h); return () => window.removeEventListener('afterprint', h); }, []);
  const print = (summary: boolean) => { setSummaryOnly(summary); setTimeout(() => window.print(), 50); };
  const inc = forYear(d.income, year), w = wealth(d, year), gains = gainsReport(d, year, calc.cfg);
  const groupRows = (g: IncomeGroup) => inc.filter((i) => incomeGroup(i.category) === g);
  const sec = (title: string, children: ReactNode, detail = true) => (detail && summaryOnly ? null
    : <section key={title} className="break-inside-avoid space-y-2"><h3 className="border-b border-line pb-1 text-sm font-semibold">{title}</h3>{children}</section>);
  return (
    <>
      <div className="space-y-4 print:hidden">
        <Card className="p-5"><div className="flex flex-wrap items-center gap-4"><div className="flex-1"><p className="font-medium">Conferência antes de exportar</p>
          <p className="text-sm text-muted">{comp.pct}% preenchido · {al.length} alerta(s){!calc.validated && ' · regras do ano não validadas'}</p></div>
          <div className="flex flex-wrap gap-2"><Button icon={Printer} variant="primary" onClick={() => print(false)}>Relatório completo (PDF)</Button><Button icon={Printer} onClick={() => print(true)}>Resumo da apuração (PDF)</Button></div></div>
          <Progress value={comp.pct / 100} className="mt-3" />
          {al.length > 0 && <ul className="mt-3 space-y-1 text-xs">{al.map((a, i) => <li key={i} className={a.level === 'danger' ? 'text-danger' : a.level === 'warn' ? 'text-warn' : 'text-muted'}>• {a.text}</li>)}</ul>}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            {([['income', 'rendimentos', 'Rendimentos'], ['deductions', 'deducoes', 'Despesas dedutíveis'], ['assets', 'bens', 'Bens e direitos'], ['liabilities', 'dividas', 'Dívidas'], ['gains', 'operacoes', 'Operações']] as const)
              .map(([k, f, l]) => <Button key={k} size="sm" icon={Download} onClick={() => csv(k, d, year, f)}>{l} (CSV)</Button>)}</div>
          <p className="mt-3 text-xs text-muted">Para PDF, escolha “Salvar como PDF” na janela de impressão. Os arquivos gerados são relatórios de conferência, não a declaração oficial nem um arquivo de importação da Receita.</p>
        </Card>
      </div>
      <Card className="space-y-5 p-6 print:border-0 print:p-0 print:shadow-none">
        <header><p className="text-lg font-semibold">Imposto de Renda — ano-calendário {year} (exercício {year + 1}){summaryOnly && ' · resumo'}</p>
          <p className="text-xs text-muted">Gerado em {new Date().toLocaleString('pt-BR')} · {DISCLAIMER}</p>
          {!calc.validated && <p className="mt-1 text-xs text-warn">{calc.cfg ? NOT_VALIDATED : `Sem regras cadastradas para ${year}: imposto não calculado.`}</p>}</header>
        {sec('Resumo da apuração (estimado)', <>
          {calc.complete && calc.simple ? <ReviewTable head={['Item', 'Completo', 'Simplificado']} rows={[
            ['Rendimentos tributáveis', money(calc.taxable), money(calc.taxable)], ['Deduções / desconto', money(calc.complete.deductions), money(calc.simple.deductions)],
            ['Base de cálculo', money(calc.complete.base), money(calc.simple.base)], ['Imposto devido', money(calc.complete.due), money(calc.simple.due)],
            ['Imposto retido', money(calc.withheld), money(calc.withheld)], ['Saldo (+ pagar / − restituir)', money(calc.complete.balance), money(calc.simple.balance)]]} />
            : <p className="text-xs text-muted">Sem regra do ano.</p>}
          {calc.best && <p className="text-xs">Menor imposto estimado: <b>{calc.best === 'simple' ? 'desconto simplificado' : 'deduções legais'}</b>. Ganho de capital/renda variável estimado: {money(gains.tax)} (pago {money(gains.paid)}).</p>}
          <p className="text-xs">Patrimônio: {money(w.prevNet)} → {money(w.currNet)} (variação {money(w.variation)}). Isentos: {money(calc.exempt)} · Exclusivos: {money(calc.exclusive)}.</p></>, false)}
        {(['tributavel', 'isento', 'exclusivo', 'pendente'] as IncomeGroup[]).filter((g) => groupRows(g).length).map((g) => sec(`Rendimentos — ${INCOME_GROUPS[g]}`,
          <ReviewTable head={['Natureza', 'Fonte pagadora', 'CPF/CNPJ', 'Retido', 'Valor']} rows={groupRows(g).map((i) => [INCOME_CATS[i.category]?.label, i.payer || i.description, i.payer_doc, money(i.tax_withheld), money(i.gross)])} />))}
        {forYear(d.dependents, year).length > 0 && sec('Dependentes', <ReviewTable head={['Nome', 'Parentesco', 'CPF', 'Nascimento']} rows={forYear(d.dependents, year).map((x) => [x.name, x.relationship, x.cpf, x.birth_date ? fmtDate(x.birth_date) : ''])} />)}
        {forYear(d.deductions, year).length > 0 && sec('Pagamentos efetuados / deduções',
          <ReviewTable head={['Tipo', 'Beneficiário', 'Prestador', 'CPF/CNPJ', 'Valor']} rows={forYear(d.deductions, year).map((x) => [DEDUCTION_CATS[x.category]?.label, x.beneficiary || 'Titular', x.provider || x.description, x.provider_doc, money(x.amount)])} />)}
        {forYear(d.assets, year).length > 0 && sec('Bens e direitos',
          <ReviewTable head={['Código', 'Discriminação', `31/12/${year - 1}`, `31/12/${year}`]} rows={forYear(d.assets, year).map((x) => [x.code, x.description + (x.disposal ? ` (${x.disposal})` : ''), money(x.prev_value ?? 0), money(x.curr_value ?? 0)])} />)}
        {forYear(d.liabilities, year).length > 0 && sec('Dívidas e ônus reais',
          <ReviewTable head={['Credor', 'Discriminação', 'Pago no ano', `31/12/${year - 1}`, `31/12/${year}`]} rows={forYear(d.liabilities, year).map((x) => [x.creditor, x.description, money(x.payments), money(x.prev_balance ?? 0), money(x.curr_balance ?? 0)])} />)}
        {forYear(d.gains, year).length > 0 && sec('Operações e ganhos de capital',
          <ReviewTable head={['Ativo', 'Descrição', 'Venda', 'Resultado', 'Imposto pago']} rows={forYear(d.gains, year).map((x) => [GAIN_CATS[x.category], x.description, fmtDate(x.sale_date), gainResult(x) == null ? 'pendente' : money(gainResult(x)!), money(x.tax_paid)])} />)}
      </Card>
    </>
  );
}

function RuleModal({ year, rule, template, onClose }: { year: number; rule: TaxData['rules'][number] | null; template?: string; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({
    config: JSON.stringify(JSON.parse(rule?.config ?? template ?? '{}'), null, 2), source: rule?.source ?? '', source_url: rule?.source_url ?? '', status: rule?.status ?? 'pendente', notes: rule?.notes ?? '',
  }), `${year}-${rule?.updated_at}`);
  const save = () => submit(async () => {
    try { JSON.parse(form.config); } catch { throw new Error('JSON inválido'); }
    await action('PUT', `/tax/rules/${year}`, form, 'Regras salvas'); onClose();
  });
  return (
    <Modal open onClose={onClose} title={`Regras do ano-calendário ${year}`} subtitle="Valores em centavos e alíquotas em %. Só marque como validada após conferir na fonte oficial." size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <div className="space-y-3">
        <Field label="Configuração (JSON)" hint="brackets: faixas anuais {upTo, rate, deduct}; simplified: {rate, cap}; deductions: {dependent, educationPerPerson, pgblPct}; reduction (opcional); obligation; gains por categoria {rate, exemptMonthlySales, pool}">
          <Textarea className="font-mono text-xs" rows={14} value={form.config} onChange={(e) => set('config', e.target.value)} spellCheck={false} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fonte oficial"><Input value={form.source} onChange={(e) => set('source', e.target.value)} placeholder="Ex.: Receita Federal — tabela anual DIRPF" /></Field>
          <Field label="Link da fonte"><Input value={form.source_url} onChange={(e) => set('source_url', e.target.value)} placeholder="https://www.gov.br/receitafederal/…" /></Field>
        </div>
        <Field label="Situação"><Select value={form.status} onChange={(e) => set('status', e.target.value as 'validada' | 'pendente')}><option value="pendente">Pendente de validação</option><option value="validada">Validada (conferida na fonte oficial)</option></Select></Field>
        <Field label="Notas"><Textarea rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
      <FormError error={error} />
    </Modal>
  );
}
function RulesSection({ v, setYear }: { v: V; setYear: (y: number) => void }) {
  const { d, year } = v;
  const action = useAction();
  const [edit, setEdit] = useState<{ year: number; template?: string } | null>(null);
  const ys = d.years.find((x) => x.year === year);
  const { form, set } = useForm(() => ({ status: ys?.status ?? 'em_preparacao', receipt: ys?.receipt ?? '', notes: ys?.notes ?? '' }), `${year}-${ys?.status}-${ys?.receipt}`);
  const latest = [...d.rules].sort((a, b) => b.year - a.year)[0];
  const copy = async () => {
    if (!await confirm({ title: `Copiar para ${year + 1}?`, message: `Copia dependentes, bens (sem os vendidos/baixados; a situação de ${year} vira a do ano anterior) e dívidas com saldo para ${year + 1}. Itens já copiados não são duplicados.`, confirmLabel: 'Copiar' })) return;
    const r = await action<{ dependents: number; assets: number; liabilities: number }>('POST', `/tax/copy/${year}`);
    toast(`Copiados: ${r.dependents} dependente(s), ${r.assets} bem(ns), ${r.liabilities} dívida(s)`); setYear(year + 1);
  };
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5"><p className="font-medium">Declaração do exercício {year + 1}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Situação"><Select value={form.status} onChange={(e) => set('status', e.target.value as typeof form.status)}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Nº do recibo"><Input value={form.receipt} onChange={(e) => set('receipt', e.target.value)} /></Field>
            <Field label="Observações" className="sm:col-span-2"><Textarea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2"><Button icon={Copy} onClick={() => copy().catch((e) => toast(e.message, 'error'))}>Copiar para {year + 1}</Button>
            <Button variant="primary" onClick={() => action('PUT', `/tax/years/${year}`, form, 'Salvo').catch((e) => toast(e.message, 'error'))}>Salvar</Button></div></Card>
        <Card><CardHeader title="Importações registradas" />
          <div className="max-h-64 divide-y divide-line overflow-y-auto px-5 pb-3 text-sm">{d.logs.filter((l) => l.year === year).map((l) => (
            <div key={l.id} className="flex justify-between gap-2 py-1.5"><span>{l.source}</span><span className="text-xs text-muted">{l.created} novo(s) · {l.skipped} ignorado(s){l.details && ` · ${l.details}`} · {fmtDate(l.created_at.slice(0, 10))}</span></div>))}
            {!d.logs.some((l) => l.year === year) && <p className="py-2 text-muted">Nenhuma importação neste ano.</p>}</div></Card>
      </div>
      <Card><CardHeader title="Regras tributárias por ano-calendário" subtitle="Faixas, limites e regras ficam aqui — nada fixo no código. Uma regra não continua valendo no ano seguinte sem ser cadastrada."
        action={<Button size="sm" icon={Plus} onClick={() => {
          const y = Number(prompt('Ano-calendário da nova regra', String(year)));
          if (!y || y < 2000 || y > 2100) return;
          if (d.rules.some((r) => r.year === y)) return toast('Esse ano já tem regras; edite-as', 'error');
          setEdit({ year: y, template: latest?.config });
        }}>Novo ano</Button>} />
        <div className="divide-y divide-line">{[...d.rules].sort((a, b) => b.year - a.year).map((r) => (
          <div key={r.year} className={cn('flex flex-wrap items-start gap-3 px-5 py-3 text-sm', r.year === year && 'bg-surface-2/40')}>
            <div className="w-28"><p className="font-medium">{r.year}</p><p className="text-xs text-muted">exercício {r.year + 1}</p></div>
            <div className="min-w-0 flex-1"><p>{r.source || 'Sem fonte'}{r.source_url && <> · <a className="text-accent hover:underline" href={r.source_url} target="_blank" rel="noreferrer">abrir fonte</a></>}</p>
              <p className="text-xs text-muted">{r.notes}</p><p className="text-xs text-muted">Atualizada em {fmtDate(r.updated_at.slice(0, 10))}</p></div>
            {r.status === 'validada' ? <Badge tone="accent">validada</Badge> : <Badge tone="warn">pendente</Badge>}
            <Button size="sm" onClick={() => setEdit({ year: r.year })}>Editar</Button>
            <IconButton icon={Trash2} label="Excluir" onClick={async () => { if (await confirm({ title: `Excluir regras de ${r.year}?`, message: 'Sem regras, o imposto do ano não é calculado.', confirmLabel: 'Excluir', danger: true })) await action('DELETE', `/tax/rules/${r.year}`); }} />
          </div>))}</div></Card>
      {edit && <RuleModal year={edit.year} rule={d.rules.find((r) => r.year === edit.year) ?? null} template={edit.template} onClose={() => setEdit(null)} />}
    </>
  );
}
