import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowLeftRight, ChevronLeft, ChevronRight, Coins, LineChart as LineIcon, Pencil, Plus, RefreshCw, Search, Trash2, Wallet } from 'lucide-react';
import { useInvest, TX_LABEL, INCOME_LABEL, PERIODS, periodRange, samplePoints, fmtQty, fmtUnit, pctFmt, parseDecimal, type PeriodKey, type Invest } from '../lib/invest.ts';
import { InvModalsProvider, useInvModals } from '../components/InvestmentModals.tsx';
import { useAction, useData } from '../lib/api.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, IconButton, Input, Money, PageHeader, PageSkeleton, Progress, Select, TabNav, Toggle, confirm, toast, cn } from '../components/ui.tsx';
import { Donut, StackedBars, TrendArea } from '../components/charts.tsx';
import { fmtDate, fmtDayMonth, money, monthLabel } from '../lib/format.ts';
import { addMonthsKey, monthKey, todayISO } from '../../shared/finance.ts';
import { net, positionAt } from '../../shared/investments.ts';

const TABS: [string, string][] = [['', 'Visão geral'], ['carteira', 'Minha carteira'], ['movimentacoes', 'Movimentações'], ['rendimentos', 'Rendimentos'], ['calendario', 'Calendário'], ['configuracoes', 'Configurações']];
const Pct = ({ v, className }: { v: number | null; className?: string }) => <span className={cn('num', v == null ? 'text-muted' : v >= 0 ? 'text-accent' : 'text-danger', className)}>{pctFmt(v)}</span>;
const Kpi = ({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) => (
  <Card className="p-4"><p className="text-xs text-muted">{label}</p><div className="mt-1 text-lg font-semibold">{children}</div>{hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}</Card>
);
const outTone = (t: string) => (t === 'sell' || t === 'withdrawal' || t === 'transfer_out' ? 'warn' : 'accent');

export default function Investments() {
  return <InvModalsProvider><Inner /></InvModalsProvider>;
}

function Inner() {
  const { invest, isLoading, error, refetch } = useInvest();
  const open = useInvModals();
  const parts = useLocation().pathname.split('/').filter(Boolean);
  const section = parts[1] ?? '';
  if (isLoading) return <PageSkeleton />;
  if (error || !invest) return <ErrorState error={error} onRetry={refetch} />;
  const empty = invest.data.investments.length === 0;
  return (
    <div className="space-y-4">
      <PageHeader title="Investimentos" subtitle="Calculado com os dados que você registra; nada sai do seu computador."
        actions={<>{!empty && <Button icon={ArrowLeftRight} onClick={() => open({ kind: 'movement' })}>Movimentação</Button>}
          <Button variant="primary" icon={Plus} onClick={() => open({ kind: 'asset' })}>Novo investimento</Button></>} />
      <TabNav label="Seções de investimentos" items={TABS.map(([path, label]) => ({
        to: `/investimentos${path ? '/' + path : ''}`, label, active: section === path || (path === 'carteira' && section === 'ativo') }))}>
        {empty && section !== 'configuracoes' ? (
          <Card><EmptyState icon={LineIcon} title="Nenhum investimento cadastrado" text="Cadastre CDBs, Tesouro, ações, FIIs, cripto… e acompanhe valor, aportes, rendimentos e rentabilidade."
            action={<Button variant="primary" icon={Plus} onClick={() => open({ kind: 'asset' })}>Cadastrar investimento</Button>} /></Card>
        ) : section === 'carteira' ? <Portfolio v={invest} /> : section === 'ativo' ? <AssetDetail v={invest} id={Number(parts[2])} />
          : section === 'movimentacoes' ? <Movements v={invest} /> : section === 'rendimentos' ? <Income v={invest} />
          : section === 'calendario' ? <Calendar v={invest} /> : section === 'configuracoes' ? <InvSettings v={invest} /> : <Overview v={invest} />}
      </TabNav>
    </div>
  );
}

function Overview({ v }: { v: Invest }) {
  const [period, setPeriod] = useState<PeriodKey>('1y');
  const [custom, setCustom] = useState({ from: addMonthsKey(monthKey(v.today), -3) + '-01', to: v.today });
  const series = useMemo(() => {
    const r = periodRange(period, v.today, v.firstDate, custom);
    return samplePoints(r.from, r.to).map((d) => ({ key: d, worth: v.valueAt(d), balance: v.netFlowsUntil(d) }));
  }, [v, period, custom]);
  const name = (id: number) => v.data.investments.find((x) => x.id === id)?.name ?? '—';
  const upcoming = v.events.filter((e) => e.date >= v.today && e.kind !== 'received').slice(0, 6);
  const contribs = v.data.investment_transactions.filter((t) => t.type === 'buy' || t.type === 'contribution' || t.type === 'reinvest').slice(0, 5);
  const incomes = v.data.investment_income.filter((i) => i.status === 'received').slice(0, 5);
  const c = v.compare12;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Kpi label="Valor atual da carteira"><Money value={v.value} /></Kpi>
        <Kpi label="Patrimônio investido (custo)" hint={<>Total aportado <Money value={v.contributed} /></>}><Money value={v.cost} /></Kpi>
        <Kpi label="Lucro / prejuízo" hint={<>Com rendimentos e vendas · <Pct v={v.totalReturnPct} /></>}><Money value={v.result} tone={v.result >= 0 ? 'income' : 'expense'} /></Kpi>
        <Kpi label="Rentabilidade no mês" hint={<>Acumulada (TWR) <Pct v={v.twrAll} /></>}><Pct v={v.monthPct} /></Kpi>
        <Kpi label="Rendimentos recebidos" hint={<>Dividendos/JCP/FII <Money value={v.dividends} /> · {v.open.length} ativos</>}><Money value={v.incomeTotal} tone="income" /></Kpi>
      </div>
      <Card>
        <CardHeader title="Evolução do patrimônio" subtitle="Valor da carteira × dinheiro líquido aportado"
          action={<div className="flex flex-wrap items-center gap-1">
            {PERIODS.map(([k, l]) => <Button key={k} size="sm" variant={period === k ? 'secondary' : 'ghost'} onClick={() => setPeriod(k)}>{l}</Button>)}
            {period === 'custom' && <><Input type="date" className="h-8 w-36 text-xs" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /><Input type="date" className="h-8 w-36 text-xs" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></>}
          </div>} />
        <div className="px-3 pb-4"><TrendArea data={series as never} xFormatter={fmtDayMonth} labelFormatter={fmtDate}
          series={[{ key: 'worth', name: 'Valor da carteira', color: 'var(--accent)' }, { key: 'balance', name: 'Aportado líquido', color: '#64748b' }]} /></div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader title="Por classe" /><div className="px-5 pb-5">
          <Donut items={v.byClass.map((x) => ({ name: x.name, value: x.value, color: x.color }))} height={170} />
          <div className="mt-3 space-y-1.5 text-xs">{v.byClass.map((x) => (
            <div key={x.name} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: x.color }} /><span className="flex-1 truncate">{x.name}</span>
              <Pct v={x.contributed ? x.result / x.contributed : null} className="w-16 text-right" /><Money value={x.value} className="w-24 text-right" /></div>))}</div>
        </div></Card>
        <Card><CardHeader title="Por instituição" /><div className="space-y-3 px-5 pb-5">{v.byInstitution.map((x) => (
          <div key={x.name}><div className="flex justify-between text-sm"><span>{x.name}</span><Money value={x.value} /></div><Progress value={v.value ? x.value / v.value : 0} color={x.color} className="mt-1.5" /></div>))}</div></Card>
        <Card><CardHeader title="Maiores posições" subtitle={<>Concentração <Badge tone={v.concentration.level === 'alta' ? 'danger' : v.concentration.level === 'moderada' ? 'warn' : 'accent'}>{v.concentration.level}</Badge> · maior ativo {pctFmt(v.concentration.top1, 0).replace('+', '')} · 3 maiores {pctFmt(v.concentration.top3, 0).replace('+', '')}</>} />
          <div className="space-y-2 px-5 pb-5">{[...v.open].sort((a, b) => b.value - a.value).slice(0, 6).map((p) => (
            <Link key={p.investment.id} to={`/investimentos/ativo/${p.investment.id}`} className="flex justify-between text-sm hover:text-accent"><span className="truncate">{p.investment.name}</span>
              <span className="text-xs text-muted">{v.value ? pctFmt(p.value / v.value, 1).replace('+', '') : ''} · <Money value={p.value} /></span></Link>))}</div></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader title="Rentabilidade" subtitle="TWR mensal encadeado (desconta aportes e retiradas) · XIRR = seu retorno anual" />
          <div className="space-y-3 px-5 pb-5 text-sm">
            <div className="grid grid-cols-3 gap-2"><div><p className="text-xs text-muted">No ano</p><Pct v={v.twrYtd} /></div><div><p className="text-xs text-muted">12 meses</p><Pct v={v.twr12} /></div><div><p className="text-xs text-muted">XIRR a.a.</p><Pct v={v.xirr} /></div></div>
            <p className="text-xs font-medium text-muted">Últimos 12 meses (mesmo período)</p>
            {(['carteira', 'CDI', 'IPCA', 'IBOV'] as const).map((k) => <div key={k} className="flex justify-between"><span>{k === 'carteira' ? 'Sua carteira' : k === 'IBOV' ? 'Ibovespa' : k}</span>{c[k] == null ? <span className="text-xs text-muted">indisponível</span> : <Pct v={c[k]} />}</div>)}
            {(c.CDI == null || c.IPCA == null || c.IBOV == null) && <p className="text-xs text-muted">Comparações precisam da série mensal do índice em <Link to="/investimentos/configuracoes" className="text-accent">Configurações</Link>.</p>}
          </div></Card>
        <Card><CardHeader title="Últimos aportes" />
          <ul className="space-y-2 px-5 pb-3 text-sm">{contribs.length ? contribs.map((t) => <li key={t.id} className="flex justify-between gap-2"><span className="truncate">{fmtDayMonth(t.date)} · {name(t.investment_id)}</span><Money value={t.amount + t.fees} /></li>) : <li className="text-muted">Nenhum aporte.</li>}</ul>
          <CardHeader title="Últimos rendimentos" />
          <ul className="space-y-2 px-5 pb-5 text-sm">{incomes.length ? incomes.map((i) => <li key={i.id} className="flex justify-between gap-2"><span className="truncate">{fmtDayMonth(i.date)} · {name(i.investment_id)}</span><Money value={net(i)} tone="income" /></li>) : <li className="text-muted">Nenhum rendimento recebido.</li>}</ul></Card>
        <Card><CardHeader title="Próximos eventos" action={<Link to="/investimentos/calendario" className="text-xs text-muted hover:text-fg">Calendário</Link>} />
          <ul className="space-y-2 px-5 pb-5 text-sm">{upcoming.length ? upcoming.map((e, i) => <li key={i} className="flex items-center justify-between gap-2"><span className="truncate">{fmtDate(e.date)} · {e.title}</span>
            <Badge tone={e.kind === 'maturity' ? 'info' : e.kind === 'expected' ? 'warn' : 'muted'}>{e.kind === 'maturity' ? 'vencimento' : e.kind === 'expected' ? 'previsto' : 'evento'}</Badge></li>) : <li className="text-muted">Nenhum evento futuro.</li>}</ul></Card>
      </div>
    </div>
  );
}

function Portfolio({ v }: { v: Invest }) {
  const nav = useNavigate();
  const [q, setQ] = useState(''); const [cls, setCls] = useState(''); const [inst, setInst] = useState(''); const [sort, setSort] = useState('value');
  const rows = v.positions.filter((p) => (!q || `${p.investment.name} ${p.investment.ticker}`.toLowerCase().includes(q.toLowerCase())) && (!cls || String(p.investment.class_id) === cls) && (!inst || String(p.investment.institution_id ?? '') === inst))
    .sort((a, b) => sort === 'name' ? a.investment.name.localeCompare(b.investment.name) : sort === 'return' ? (b.returnPct ?? -9) - (a.returnPct ?? -9) : b.value - a.value);
  return (
    <Card>
      <div className="grid gap-2 p-4 sm:grid-cols-4">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ativo" className="pl-9" /></div>
        <Select value={cls} onChange={(e) => setCls(e.target.value)}><option value="">Todas as classes</option>{v.data.investment_classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select value={inst} onChange={(e) => setInst(e.target.value)}><option value="">Todas as instituições</option>{v.data.investment_institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value)}><option value="value">Maior patrimônio</option><option value="return">Maior rentabilidade</option><option value="name">Ordem alfabética</option></Select>
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm">
        <thead><tr className="border-y border-line text-left text-xs text-muted">{['Ativo', 'Classe', 'Qtd.', 'Preço médio', 'Preço atual', 'Investido', 'Valor atual', 'Resultado', 'Rentab.'].map((h, i) => <th key={h} className={cn('px-4 py-2 font-medium', i > 1 && 'text-right')}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{rows.map((p) => (
          <tr key={p.investment.id} onClick={() => nav(`/investimentos/ativo/${p.investment.id}`)} className={cn('cursor-pointer hover:bg-surface-2/50', p.value === 0 && p.qty === 0 && 'opacity-50')}>
            <td className="px-4 py-2.5"><p className="font-medium">{p.investment.name}</p><p className="text-xs text-muted">{p.investment.ticker || (p.investment.institution_id ? v.instById.get(p.investment.institution_id)?.name : '')}</p></td>
            <td className="px-4"><span className="flex items-center gap-1.5 text-xs"><span className="size-2 rounded-full" style={{ background: v.classById.get(p.investment.class_id)?.color }} />{v.classById.get(p.investment.class_id)?.name}</span></td>
            <td className="num px-4 text-right">{p.usesQuantity ? fmtQty(p.qty) : '—'}</td>
            <td className="num px-4 text-right">{p.usesQuantity ? fmtUnit(p.avgPrice) : '—'}</td>
            <td className="num px-4 text-right">{p.usesQuantity ? fmtUnit(p.lastPrice?.unit_price ?? null) : '—'}{!p.lastPrice && <span className="block text-[10px] text-warn">sem cotação</span>}</td>
            <td className="px-4 text-right"><Money value={p.cost} /></td>
            <td className="px-4 text-right"><Money value={p.value} className="font-medium" /></td>
            <td className="px-4 text-right"><Money value={p.result} tone={p.result >= 0 ? 'income' : 'expense'} /></td>
            <td className="px-4 text-right"><Pct v={p.returnPct} /></td>
          </tr>))}</tbody>
      </table>{!rows.length && <EmptyState icon={Search} title="Nenhum ativo com esses filtros" />}</div>
    </Card>
  );
}

function AssetDetail({ v, id }: { v: Invest; id: number }) {
  const open = useInvModals(); const action = useAction(); const nav = useNavigate();
  const p = v.positions.find((x) => x.investment.id === id);
  if (!p) return <Card><EmptyState icon={Wallet} title="Investimento não encontrado" action={<Link to="/investimentos/carteira"><Button>Voltar</Button></Link>} /></Card>;
  const a = p.investment;
  const txs = v.data.investment_transactions.filter((t) => t.investment_id === id);
  const prices = v.data.investment_prices.filter((x) => x.investment_id === id).slice().reverse();
  const incomes = v.data.investment_income.filter((x) => x.investment_id === id);
  const evo: { key: string; worth: number; balance: number }[] = [];
  for (let k = monthKey(txs.length ? txs[txs.length - 1].date : a.start_date); k <= monthKey(v.today); k = addMonthsKey(k, 1)) {
    const pos = positionAt(a, v.data, k === monthKey(v.today) ? v.today : `${k}-28`); evo.push({ key: k, worth: pos.value, balance: pos.cost });
  }
  const del = async (kind: string, rid: number, msg: string) => {
    if (await confirm({ title: 'Excluir registro?', message: msg, confirmLabel: 'Excluir', danger: true })) await action('DELETE', `/inv/${kind}/${rid}`, undefined, 'Excluído').catch((e) => toast(e.message, 'error'));
  };
  const info = [a.rate_type === 'pos' && a.cdi_pct ? `${a.cdi_pct}% do CDI` : null, a.rate_type && a.rate_type !== 'pos' && a.fixed_rate != null ? `${a.index_name ? a.index_name + ' + ' : ''}${a.fixed_rate}% a.a.` : null,
    a.maturity_date ? `vence ${fmtDate(a.maturity_date)}` : null, a.liquidity ? `liquidez ${a.liquidity}` : null, a.grace_date ? `carência até ${fmtDate(a.grace_date)}` : null].filter(Boolean).join(' · ');
  return (
    <div className="space-y-4">
      <Link to="/investimentos/carteira" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ChevronLeft className="size-4" />Carteira</Link>
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-xs text-muted">{v.classById.get(a.class_id)?.name}{a.institution_id ? ` · ${v.instById.get(a.institution_id)?.name}` : ''}{a.issuer ? ` · emissor ${a.issuer}` : ''}</p>
            <h2 className="text-xl font-semibold">{a.name} {a.ticker && <span className="text-muted">{a.ticker}</span>}</h2>{info && <p className="mt-1 text-xs text-muted">{info}</p>}</div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={ArrowLeftRight} onClick={() => open({ kind: 'movement', initial: { investment_id: id, type: p.usesQuantity ? 'buy' : 'contribution' } })}>Movimentação</Button>
            <Button size="sm" icon={RefreshCw} onClick={() => open({ kind: 'price', investment: a })}>Atualizar {p.usesQuantity ? 'preço' : 'valor'}</Button>
            <Button size="sm" icon={Coins} onClick={() => open({ kind: 'income', initial: { investment_id: id } })}>Rendimento</Button>
            <IconButton icon={Pencil} label="Editar" onClick={() => open({ kind: 'asset', asset: a })} />
            <IconButton icon={Trash2} label="Excluir" className="hover:text-danger" onClick={async () => {
              if (await confirm({ title: 'Excluir investimento?', danger: true, confirmLabel: 'Excluir', message: `"${a.name}", com movimentações, cotações e rendimentos, será excluído. Lançamentos ligados nas contas também saem (o saldo volta).` })) {
                await action('DELETE', `/inv/assets/${id}`, undefined, 'Investimento excluído'); nav('/investimentos/carteira');
              }
            }} />
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-6">
          <div><p className="text-xs text-muted">Valor atual</p><Money value={p.value} className="font-semibold" /></div>
          <div><p className="text-xs text-muted">Investido (custo)</p><Money value={p.cost} /></div>
          <div><p className="text-xs text-muted">Resultado</p><Money value={p.result} tone={p.result >= 0 ? 'income' : 'expense'} /> <Pct v={p.returnPct} className="text-xs" /></div>
          {p.usesQuantity && <div><p className="text-xs text-muted">Qtd. · preço médio</p><span className="num">{fmtQty(p.qty)} · {fmtUnit(p.avgPrice)}</span></div>}
          <div><p className="text-xs text-muted">Rendimentos</p><Money value={p.income} tone="income" /></div>
          <div><p className="text-xs text-muted">Última cotação</p>{p.lastPrice ? <span className="text-xs">{p.usesQuantity ? fmtUnit(p.lastPrice.unit_price) : money(p.lastPrice.value ?? 0)} · {fmtDate(p.lastPrice.date)} · fonte {p.lastPrice.source}</span> : <span className="text-xs text-warn">sem cotação (usa o custo)</span>}</div>
        </div>
      </Card>
      <Card><CardHeader title="Evolução" subtitle="Valor × custo ao fim de cada mês" /><div className="px-3 pb-4"><TrendArea data={evo as never} height={220} series={[{ key: 'worth', name: 'Valor', color: 'var(--accent)' }, { key: 'balance', name: 'Custo', color: '#64748b' }]} /></div></Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2"><CardHeader title="Movimentações" /><div className="divide-y divide-line pb-2">{txs.map((t) => (
          <div key={t.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <span className="w-20 text-xs text-muted">{fmtDate(t.date)}</span><Badge tone={outTone(t.type)}>{TX_LABEL[t.type]}</Badge>
            <span className="flex-1 truncate text-xs text-muted">{t.quantity ? `${fmtQty(t.quantity)} × ${fmtUnit(t.unit_price)}` : ''}{t.fees ? ` · taxas ${money(t.fees)}` : ''}{t.bank_tx_id ? ' · na conta' : ''}{t.notes ? ` · ${t.notes}` : ''}</span>
            <Money value={t.amount} />
            {!t.transfer_group && <IconButton icon={Pencil} label="Editar" onClick={() => open({ kind: 'movement', initial: t })} />}
            <IconButton icon={Trash2} label="Excluir" onClick={() => del('movements', t.id, t.bank_tx_id ? 'O lançamento ligado na conta também será excluído.' : 'A movimentação será excluída.')} />
          </div>))}</div></Card>
        <div className="space-y-4">
          <Card><CardHeader title="Histórico de cotações" /><div className="max-h-64 divide-y divide-line overflow-y-auto pb-2">{prices.length ? prices.map((x) => (
            <div key={x.id} className="flex items-center gap-2 px-5 py-2 text-sm"><span className="flex-1 text-xs text-muted">{fmtDate(x.date)} · {x.source}</span><span className="num">{x.unit_price != null ? fmtUnit(x.unit_price) : money(x.value ?? 0)}</span>
              <IconButton icon={Trash2} label="Excluir cotação" onClick={() => del('prices', x.id, 'A cotação será removida do histórico.')} /></div>)) : <p className="px-5 pb-4 text-sm text-muted">Nenhuma cotação registrada.</p>}</div></Card>
          <Card><CardHeader title="Rendimentos" /><div className="divide-y divide-line pb-2">{incomes.length ? incomes.map((i) => (
            <button key={i.id} onClick={() => open({ kind: 'income', initial: i })} className="flex w-full items-center gap-2 px-5 py-2 text-left text-sm hover:bg-surface-2/50">
              <span className="flex-1 text-xs text-muted">{fmtDate(i.date)} · {INCOME_LABEL[i.type]}</span>{i.status === 'expected' && <Badge tone="warn">previsto</Badge>}<Money value={net(i)} tone="income" /></button>)) : <p className="px-5 pb-4 text-sm text-muted">Nenhum rendimento.</p>}</div></Card>
        </div>
      </div>
    </div>
  );
}

function Movements({ v }: { v: Invest }) {
  const open = useInvModals(); const action = useAction();
  const [asset, setAsset] = useState(''); const [type, setType] = useState('');
  const rows = v.data.investment_transactions.filter((t) => (!asset || String(t.investment_id) === asset) && (!type || t.type === type));
  const name = (id: number) => v.data.investments.find((x) => x.id === id)?.name ?? '—';
  return (
    <Card>
      <div className="flex flex-wrap gap-2 p-4">
        <Select className="w-56" value={asset} onChange={(e) => setAsset(e.target.value)}><option value="">Todos os ativos</option>{v.data.investments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Select className="w-56" value={type} onChange={(e) => setType(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TX_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <div className="ml-auto flex gap-2"><Button icon={ArrowLeftRight} onClick={() => open({ kind: 'transfer' })} disabled={v.data.investments.length < 2}>Transferir entre ativos</Button>
          <Button variant="primary" icon={Plus} onClick={() => open({ kind: 'movement' })}>Nova movimentação</Button></div>
      </div>
      <div className="divide-y divide-line border-t border-line">{rows.length ? rows.map((t) => (
        <div key={t.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
          <span className="w-20 text-xs text-muted">{fmtDate(t.date)}</span><Badge tone={outTone(t.type)}>{TX_LABEL[t.type]}</Badge>
          <Link to={`/investimentos/ativo/${t.investment_id}`} className="min-w-0 flex-1 truncate hover:text-accent">{name(t.investment_id)}
            <span className="ml-2 text-xs text-muted">{t.quantity ? `${fmtQty(t.quantity)} × ${fmtUnit(t.unit_price)}` : ''}{t.fees ? ` · taxas ${money(t.fees)}` : ''}{t.bank_tx_id ? ' · na conta' : ''}</span></Link>
          <Money value={t.amount} />
          {!t.transfer_group && <IconButton icon={Pencil} label="Editar" onClick={() => open({ kind: 'movement', initial: t })} />}
          <IconButton icon={Trash2} label="Excluir" onClick={async () => {
            if (await confirm({ title: 'Excluir movimentação?', danger: true, confirmLabel: 'Excluir', message: t.transfer_group ? 'As duas pontas da transferência serão excluídas.' : t.bank_tx_id ? 'O lançamento ligado na conta também será excluído.' : 'A movimentação será excluída.' }))
              await action('DELETE', `/inv/movements/${t.id}`, undefined, 'Movimentação excluída').catch((e) => toast(e.message, 'error'));
          }} />
        </div>)) : <EmptyState icon={ArrowLeftRight} title="Nenhuma movimentação" />}</div>
    </Card>
  );
}

function Income({ v }: { v: Invest }) {
  const open = useInvModals(); const action = useAction();
  const name = (id: number) => v.data.investments.find((x) => x.id === id)?.name ?? '—';
  const byMonth = new Map<string, { key: string; received: number; expected: number }>();
  for (let k = addMonthsKey(monthKey(v.today), -11); k <= addMonthsKey(monthKey(v.today), 2); k = addMonthsKey(k, 1)) byMonth.set(k, { key: k, received: 0, expected: 0 });
  for (const i of v.data.investment_income) { const m = byMonth.get(monthKey(i.date)); if (m) m[i.status === 'received' ? 'received' : 'expected'] += net(i); }
  const byAsset = new Map<number, number>();
  for (const i of v.data.investment_income) if (i.status === 'received') byAsset.set(i.investment_id, (byAsset.get(i.investment_id) ?? 0) + net(i));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Recebido no mês"><Money value={v.incomeMonth} tone="income" /></Kpi>
        <Kpi label="Recebido no ano"><Money value={v.incomeYear} tone="income" /></Kpi>
        <Kpi label="Total acumulado"><Money value={v.incomeTotal} tone="income" /></Kpi>
        <Kpi label="Previsto (ainda não recebido)"><Money value={v.data.investment_income.filter((i) => i.status === 'expected').reduce((s, i) => s + net(i), 0)} /></Kpi>
      </div>
      <Card><CardHeader title="Rendimentos por mês" subtitle="Recebidos × previstos — previsto não é dinheiro recebido" action={<Button variant="primary" size="sm" icon={Plus} onClick={() => open({ kind: 'income' })}>Novo rendimento</Button>} />
        <div className="px-3 pb-4"><StackedBars data={[...byMonth.values()]} bars={[{ key: 'received', name: 'Recebido', color: 'var(--accent)' }, { key: 'expected', name: 'Previsto', color: '#eab308' }]} height={220} /></div></Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card><CardHeader title="Por ativo" /><div className="space-y-2 px-5 pb-5 text-sm">{[...byAsset].sort((a, b) => b[1] - a[1]).map(([id, val]) => <div key={id} className="flex justify-between"><span className="truncate">{name(id)}</span><Money value={val} tone="income" /></div>)}
          {!byAsset.size && <p className="text-muted">Nada recebido ainda.</p>}</div></Card>
        <Card className="lg:col-span-2"><CardHeader title="Histórico" /><div className="divide-y divide-line pb-2">{v.data.investment_income.map((i) => (
          <div key={i.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <span className="w-20 text-xs text-muted">{fmtDate(i.date)}</span>
            <span className="min-w-0 flex-1 truncate">{name(i.investment_id)} <span className="text-xs text-muted">· {INCOME_LABEL[i.type]}{i.tax ? ` · bruto ${money(i.gross)}, IR ${money(i.tax)}` : ''}{i.bank_tx_id ? ' · na conta' : ''}</span></span>
            <Badge tone={i.status === 'received' ? 'accent' : 'warn'}>{i.status === 'received' ? 'recebido' : 'previsto'}</Badge><Money value={net(i)} tone={i.status === 'received' ? 'income' : undefined} />
            {i.status === 'expected' && <Button size="sm" variant="ghost" onClick={() => open({ kind: 'income', initial: { ...i, status: 'received' } })}>Recebi</Button>}
            <IconButton icon={Pencil} label="Editar" onClick={() => open({ kind: 'income', initial: i })} />
            <IconButton icon={Trash2} label="Excluir" onClick={async () => {
              if (await confirm({ title: 'Excluir rendimento?', danger: true, confirmLabel: 'Excluir', message: i.bank_tx_id ? 'A receita ligada na conta também será excluída.' : 'O rendimento será excluído.' }))
                await action('DELETE', `/inv/income/${i.id}`, undefined, 'Rendimento excluído');
            }} />
          </div>))}{!v.data.investment_income.length && <EmptyState icon={Coins} title="Nenhum rendimento registrado" />}</div></Card>
      </div>
    </div>
  );
}

function Calendar({ v }: { v: Invest }) {
  const open = useInvModals(); const action = useAction();
  const [month, setMonth] = useState(monthKey(todayISO()));
  const [y, m] = month.split('-').map(Number);
  const firstDow = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
  const dot = (k: string) => (k === 'maturity' ? 'bg-sky-500' : k === 'expected' ? 'bg-warn' : k === 'received' ? 'bg-accent' : 'bg-muted');
  const kindLabel = { maturity: 'vencimento', expected: 'previsto', received: 'recebido', manual: 'evento' } as const;
  const list = v.events.filter((e) => monthKey(e.date) === month);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-4 lg:col-span-2">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <IconButton icon={ChevronLeft} label="Mês anterior" onClick={() => setMonth(addMonthsKey(month, -1))} />
          <span className="w-40 text-center font-medium">{monthLabel(month, true)}</span>
          <IconButton icon={ChevronRight} label="Próximo mês" onClick={() => setMonth(addMonthsKey(month, 1))} />
          <div className="ml-auto flex flex-wrap gap-3 text-xs text-muted">{Object.entries(kindLabel).map(([k, l]) => <span key={k} className="flex items-center gap-1"><span className={`size-2 rounded-full ${dot(k)}`} />{l}</span>)}</div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">{['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => <div key={d}>{d}</div>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: firstDow }, (_, i) => <div key={'e' + i} />)}
          {Array.from({ length: days }, (_, i) => {
            const d = `${month}-${String(i + 1).padStart(2, '0')}`; const evs = v.events.filter((e) => e.date === d);
            return <div key={d} title={evs.map((e) => e.title).join('\n')} className={cn('min-h-16 rounded-lg border p-1.5 text-xs', d === v.today ? 'border-accent/60' : 'border-line')}>
              <span className="text-muted">{i + 1}</span>
              <div className="mt-1 space-y-0.5">{evs.slice(0, 3).map((e, j) => <div key={j} className="flex items-center gap-1"><span className={`size-1.5 shrink-0 rounded-full ${dot(e.kind)}`} /><span className="truncate">{e.title.split(' — ').pop()}</span></div>)}</div>
            </div>;
          })}
        </div>
      </Card>
      <Card><CardHeader title={`Eventos de ${monthLabel(month, true).toLowerCase()}`} action={<Button size="sm" icon={Plus} onClick={() => open({ kind: 'event' })}>Evento</Button>} />
        <div className="divide-y divide-line pb-2">{list.length ? list.map((e, i) => (
          <div key={i} className="flex items-center gap-2 px-5 py-2.5 text-sm"><span className={`size-2 shrink-0 rounded-full ${dot(e.kind)}`} />
            <span className="min-w-0 flex-1"><span className="block truncate">{e.title}</span><span className="text-xs text-muted">{fmtDate(e.date)} · {kindLabel[e.kind]}</span></span>
            {e.amount != null && <Money value={e.amount} />}
            {e.kind === 'manual' && <IconButton icon={Trash2} label="Excluir evento" onClick={() => action('DELETE', `/inv/events/${e.ref}`, undefined, 'Evento excluído')} />}
          </div>)) : <p className="px-5 pb-4 text-sm text-muted">Nenhum evento neste mês.</p>}</div></Card>
    </div>
  );
}

type QuoteReport = { at: string; prices: { name: string; ticker: string; source: string; price?: number; date?: string; error?: string }[]; indices: Record<string, string>; skipped: string[] };
function AutoQuotes() {
  const action = useAction();
  const s: Record<string, string> = useData().data?.settings ?? {};
  const [token, setToken] = useState(''); const [busy, setBusy] = useState(false);
  const on = s.quotes_enabled === '1';
  const set = (k: string, val: string, msg?: string) => action('PUT', '/settings', { [k]: val }, msg).catch((e) => toast(e.message, 'error'));
  let report: QuoteReport | null = null;
  try { report = s.quotes_last_report ? JSON.parse(s.quotes_last_report) : null; } catch { }
  const update = async () => {
    setBusy(true);
    try { const r = await action<QuoteReport>('POST', '/inv/quotes/update'); const bad = r.prices.filter((p) => p.error).length; toast(bad ? `Atualizado, ${bad} sem cotação` : 'Cotações e índices atualizados', bad ? 'error' : undefined); }
    catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };
  return (
    <Card><CardHeader title="Cotações automáticas" subtitle="Opcional. Só os códigos (ex.: PETR4, BTC) saem do computador; nenhum valor, quantidade ou conta." />
      <div className="space-y-3 px-5 pb-5 text-sm">
        <label className="flex items-center justify-between gap-3"><span>Ativar busca de cotações e índices</span><Toggle checked={on} onChange={(c) => set('quotes_enabled', c ? '1' : '0')} label="Ativar cotações" /></label>
        {on && <>
          <label className="flex items-center justify-between gap-3"><span>Atualizar sozinho ao abrir (1× por dia)</span><Toggle checked={s.quotes_auto === '1'} onChange={(c) => set('quotes_auto', c ? '1' : '0')} label="Atualizar ao abrir" /></label>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted">
            <li>Ações, FIIs, ETFs e BDRs: brapi.dev (atraso ~15 min ou fechamento)</li>
            <li>Cripto: CoinGecko, em reais</li>
            <li>CDI e IPCA: Banco Central · Ibovespa: Yahoo Finance (mensal)</li>
          </ul>
          <div><p className="mb-1 text-xs text-muted">Token da brapi {s.brapi_token_set === '1' ? '(salvo)' : '(sem token só PETR4, VALE3, ITUB4 e MGLU3)'} · crie grátis em brapi.dev</p>
            <div className="flex gap-2"><Input type="password" autoComplete="off" className="flex-1" placeholder={s.brapi_token_set === '1' ? '••••••••' : 'cole o token'} value={token} onChange={(e) => setToken(e.target.value)} />
              <Button onClick={async () => { await set('brapi_token', token.trim(), token.trim() ? 'Token salvo' : 'Token removido'); setToken(''); }}>{token.trim() || s.brapi_token_set !== '1' ? 'Salvar' : 'Remover'}</Button></div></div>
          <Button variant="primary" icon={RefreshCw} disabled={busy} onClick={update}>{busy ? 'Atualizando…' : 'Atualizar cotações agora'}</Button>
          {report && <div className="rounded-lg border border-line p-3 text-xs">
            <p className="mb-1 text-muted">Última atualização: {new Date(report.at).toLocaleString('pt-BR')}</p>
            {report.prices.map((p) => <p key={p.ticker + p.source} className="flex justify-between gap-2"><span>{p.ticker} <span className="text-muted">· {p.source}</span></span>
              {p.error ? <span className="text-red-400">{p.error}</span> : <span className="num">{fmtUnit(p.price!)} <span className="text-muted">em {fmtDate(p.date!)}</span></span>}</p>)}
            {Object.entries(report.indices).map(([k, t]) => <p key={k} className="flex justify-between gap-2"><span>{k === 'IBOV' ? 'Ibovespa' : k}</span><span className={t.startsWith('erro') ? 'text-red-400' : 'text-muted'}>{t}</span></p>)}
            {report.skipped.length > 0 && <p className="mt-1 text-muted">Sem fonte automática (atualize manualmente): {report.skipped.join(', ')}</p>}
          </div>}
        </>}
        {!on && <p className="text-xs text-muted">Desligado: tudo funciona offline com os valores que você informa.</p>}
      </div></Card>
  );
}

function InvSettings({ v }: { v: Invest }) {
  const action = useAction();
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [bench, setBench] = useState({ code: 'CDI', month: addMonthsKey(monthKey(v.today), -1), pct: '' });
  const savePrices = async () => {
    const items = Object.entries(prices).map(([id, s]) => {
      const p = v.positions.find((x) => x.investment.id === Number(id))!; const n = parseDecimal(s);
      return n == null ? null : { investment_id: Number(id), date: v.today, unit_price: p.usesQuantity ? n * 100 : null, value: p.usesQuantity ? null : Math.round(n * 100) };
    }).filter(Boolean);
    if (!items.length) return toast('Preencha ao menos um valor', 'error');
    await action('POST', '/inv/prices', { items }, `${items.length} cotação(ões) registrada(s)`).then(() => setPrices({})).catch((e) => toast(e.message, 'error'));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader title="Atualizar cotações" subtitle="Valores digitados por você (fonte “manual”), com a data de hoje. O histórico é mantido." />
        <div className="divide-y divide-line">{v.open.map((p) => (
          <div key={p.investment.id} className="flex items-center gap-3 px-5 py-2 text-sm">
            <span className="min-w-0 flex-1"><span className="block truncate">{p.investment.name}</span><span className="text-xs text-muted">{p.lastPrice ? `${p.usesQuantity ? fmtUnit(p.lastPrice.unit_price) : money(p.lastPrice.value ?? 0)} em ${fmtDate(p.lastPrice.date)} · ${p.lastPrice.source}` : 'sem cotação'}</span></span>
            <div className="w-36 shrink-0"><Input className="h-8 text-right" inputMode="decimal" placeholder={p.usesQuantity ? 'preço R$' : 'valor total R$'} value={prices[p.investment.id] ?? ''} onChange={(e) => setPrices({ ...prices, [p.investment.id]: e.target.value.replace(/[^\d.,]/g, '') })} /></div>
          </div>))}{!v.open.length && <p className="px-5 py-3 text-sm text-muted">Nenhum investimento com posição.</p>}</div>
        <div className="flex justify-end p-4"><Button variant="primary" icon={RefreshCw} onClick={savePrices} disabled={!v.open.length}>Salvar cotações</Button></div></Card>
      <div className="space-y-4">
        <Card><CardHeader title="Índices de referência (CDI, IPCA, Ibovespa)" subtitle="Variação mensal em %, de fonte oficial (Banco Central, IBGE, B3). Meses faltando deixam a comparação “indisponível”." />
          <div className="flex flex-wrap items-end gap-2 px-5">
            <Select className="w-28" value={bench.code} onChange={(e) => setBench({ ...bench, code: e.target.value })}><option>CDI</option><option>IPCA</option><option value="IBOV">Ibovespa</option></Select>
            <Input type="month" className="w-40" value={bench.month} onChange={(e) => setBench({ ...bench, month: e.target.value })} />
            <Input className="w-24" placeholder="% mês" inputMode="decimal" value={bench.pct} onChange={(e) => setBench({ ...bench, pct: e.target.value.replace(/[^\d.,-]/g, '') })} />
            <Button onClick={async () => { const pct = parseDecimal(bench.pct); if (pct == null) return toast('Informe a variação', 'error'); await action('PUT', '/inv/benchmarks', { code: bench.code, month: bench.month, pct }, 'Índice salvo'); setBench({ ...bench, pct: '', month: addMonthsKey(bench.month, 1) }); }}>Salvar</Button>
          </div>
          <div className="max-h-56 divide-y divide-line overflow-y-auto px-5 py-3 text-sm">{[...v.data.investment_benchmarks].reverse().map((b) => (
            <div key={b.code + b.month} className="flex items-center gap-2 py-1.5"><span className="w-14 font-medium">{b.code === 'IBOV' ? 'Ibov.' : b.code}</span><span className="flex-1 text-muted">{monthLabel(b.month, true)} · {b.source}</span><span className="num">{String(b.pct).replace('.', ',')}%</span>
              <IconButton icon={Trash2} label="Excluir" onClick={() => action('DELETE', `/inv/benchmarks/${b.code}/${b.month}`)} /></div>))}
            {!v.data.investment_benchmarks.length && <p className="text-muted">Nenhum índice cadastrado.</p>}</div></Card>
        <Card><CardHeader title="Instituições" /><div className="divide-y divide-line px-5 pb-3 text-sm">{v.data.investment_institutions.map((i) => (
          <div key={i.id} className="flex items-center gap-2 py-1.5"><span className="flex-1">{i.name}</span>
            <IconButton icon={Pencil} label="Renomear" onClick={async () => { const n = prompt('Novo nome', i.name); if (n?.trim()) await action('PUT', `/inv/institutions/${i.id}`, { name: n.trim() }, 'Renomeada').catch((e) => toast(e.message, 'error')); }} />
            <IconButton icon={Trash2} label="Excluir" onClick={async () => { if (await confirm({ title: 'Excluir instituição?', message: 'Os investimentos dela ficam sem instituição.', confirmLabel: 'Excluir', danger: true })) await action('DELETE', `/inv/institutions/${i.id}`); }} /></div>))}
          {!v.data.investment_institutions.length && <p className="py-2 text-muted">Criadas automaticamente ao cadastrar investimentos.</p>}</div></Card>
        <AutoQuotes />
      </div>
    </div>
  );
}
