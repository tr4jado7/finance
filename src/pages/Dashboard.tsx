import { useMemo, useState, type ReactNode } from 'react';
import { AccountFilter, filterByAccounts, useAccountSelection } from '../components/AccountFilter.tsx';
import { Link } from 'react-router';
import { ArrowDownLeft, ArrowUpRight, CalendarClock, CreditCard, Landmark, Plus, Scale, Target, TrendingDown, TrendingUp, Wallet, AlertCircle, HandCoins, PieChart as PieIcon } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { usePeriod, previousRange } from '../lib/period.tsx';
import { summarize, monthlySeries, monthKey, addMonthsKey } from '../../shared/finance.ts';
import { peopleView } from '../../shared/people.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Money, PageSkeleton, Progress, Segmented, Tip, cn } from '../components/ui.tsx';
import { IncomeExpenseBars, TrendArea, Donut, StackedBars } from '../components/charts.tsx';
import { TxRow } from '../components/TxRow.tsx';
import { useTxModal } from '../components/TransactionModal.tsx';
import { fmtDayMonth, pct } from '../lib/format.ts';
import { buildInvest } from '../lib/invest.ts';

function Delta({ now, prev, invert }: { now: number; prev: number; invert?: boolean }) {
  if (!prev) return <span className="text-xs text-muted">sem base anterior</span>;
  const d = (now - prev) / Math.abs(prev);
  const good = invert ? d <= 0 : d >= 0;
  const Icon = d >= 0 ? TrendingUp : TrendingDown;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', good ? 'text-accent' : 'text-danger')}>
      <Icon className="size-3.5" />{pct(Math.abs(d))}<span className="font-normal text-muted">vs. período anterior</span>
    </span>
  );
}

function Kpi({ label, value, icon: Icon, tone, children }: { label: string; value: number; icon: typeof Wallet; tone?: 'income' | 'expense'; children?: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between text-xs text-muted">{label}<Icon className="size-4" /></div>
      <Money value={value} tone={tone} className="mt-2 block text-2xl font-semibold tracking-tight" />
      <div className="mt-2">{children}</div>
    </Card>
  );
}

function Row({ label, value, tip }: { label: string; value: ReactNode; tip?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-1 text-muted">{label}{tip && <Tip text={tip}><AlertCircle className="size-3" /></Tip>}</span>
      {value}
    </div>
  );
}

export default function Dashboard() {
  const { data: allData, ledger, isLoading, error, refetch } = useLedger();
  const period = usePeriod();
  const openTx = useTxModal();
  const [chart, setChart] = useState<'compare' | 'flow' | 'balance'>('compare');
  const { selected, filtered, ids, pick } = useAccountSelection('fin.dashAccounts', allData?.accounts);
  const data = useMemo(() => (allData && filtered ? filterByAccounts(allData, ids) : allData), [allData, filtered, ids]);

  const view = useMemo(() => {
    if (!data || !ledger) return null;
    const s = summarize(data, period.from, period.to);
    const prev = previousRange(period.from, period.to);
    const p = summarize(data, prev.from, prev.to);
    const endKey = monthKey(period.to < ledger.today ? period.to : ledger.today);
    let startKey = monthKey(period.from);
    if (startKey > addMonthsKey(endKey, -5)) startKey = addMonthsKey(endKey, -5);
    const series = monthlySeries(data, startKey, endKey, ledger.today);
    const cats = [...s.byCategory.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const top = cats.slice(0, 6).map(([id, value]) => { const c = id ? ledger.catById.get(id) : null; return { name: c?.name ?? 'Sem categoria', value, color: c?.color ?? '#71717a' }; });
    const rest = cats.slice(6).reduce((a, [, v]) => a + v, 0);
    if (rest) top.push({ name: 'Outras', value: rest, color: '#52525b' });
    return { s, p, series, cats: top };
  }, [data, ledger, period.from, period.to]);

  const inv = useMemo(() => (data ? buildInvest(data) : null), [data]);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger || !view) return <ErrorState error={error} onRetry={refetch} />;

  if (!allData!.accounts.length && !allData!.cards.length) {
    return (
      <Card className="mx-auto mt-10 max-w-lg">
        <EmptyState icon={Landmark} title="Vamos começar" text="Cadastre sua primeira conta bancária para acompanhar seu saldo, receitas e despesas."
          action={<Link to="/contas"><Button variant="primary" icon={Plus}>Adicionar conta</Button></Link>} />
      </Card>
    );
  }

  const { s, p, series } = view;
  const cardIds = new Set(data.cards.map((c) => c.id));
  const cardsView = ledger.cards.filter((c) => cardIds.has(c.card.id));
  const balance = data.accounts.reduce((sum, a) => sum + (ledger.balances.get(a.id) ?? 0), 0);
  const invoicesDue = cardsView.reduce((sum, c) => sum + c.current.remaining + c.toPay.reduce((a, i) => a + i.remaining, 0), 0);
  const futureCommitments = cardsView.reduce((sum, c) => sum + c.invoices.filter((i) => i.status === 'future').reduce((a, i) => a + i.remaining, 0), 0);
  const availableCredit = cardsView.reduce((sum, c) => sum + Math.max(0, c.available), 0);
  const totalLimit = data.cards.reduce((sum, c) => sum + c.credit_limit, 0);
  const free = balance - invoicesDue;
  const budgetLeft = ledger.overallBudget ? ledger.overallBudget - ledger.monthSummary.expense : null;
  const recent = data.transactions.filter((t) => t.date <= ledger.today).slice(0, 7);
  const limitUse = totalLimit ? 1 - availableCredit / totalLimit : 0;
  const owed = peopleView(allData!, ledger.today).reduce((sum, v) => sum + Math.max(0, v.balance), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {filtered && <span className="text-xs text-muted">Mostrando só as contas selecionadas{data.cards.length ? ' e seus cartões' : ''} · orçamentos, metas e patrimônio continuam gerais</span>}
        <AccountFilter accounts={allData!.accounts} selected={selected} onChange={pick} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="relative overflow-hidden p-6 lg:col-span-2">
          <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-accent/10 blur-3xl" />
          <p className="flex items-center gap-2 text-sm text-muted"><Landmark className="size-4" />{filtered ? 'Saldo nas contas selecionadas' : 'Saldo em contas'}</p>
          <Money value={balance} className="mt-2 block text-4xl font-semibold tracking-tight md:text-5xl" />
          <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <div>
              <p className="flex items-center gap-1 text-xs text-muted">Livre após faturas <Tip text="Saldo das contas menos as faturas em aberto (atual + fechadas não pagas)."><AlertCircle className="size-3" /></Tip></p>
              <Money value={free} tone={free < 0 ? 'expense' : undefined} className="font-semibold" />
            </div>
            {budgetLeft !== null && (
              <div>
                <p className="text-xs text-muted">Ainda pode gastar no mês</p>
                <Money value={budgetLeft} tone={budgetLeft < 0 ? 'expense' : 'income'} className="font-semibold" />
              </div>
            )}
            <div>
              <p className="text-xs text-muted">Guardado em metas</p>
              <Money value={ledger.totalSaved} className="font-semibold" />
            </div>
            {owed > 0 && (
              <Link to="/pessoas" className="group">
                <p className="flex items-center gap-1 text-xs text-muted group-hover:text-fg"><HandCoins className="size-3" />Te devem</p>
                <Money value={owed} tone="income" className="font-semibold" />
              </Link>
            )}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {data.accounts.map((a) => (
              <Link key={a.id} to={`/contas/${a.id}`} className="flex items-center gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-1.5 text-xs transition hover:border-muted/40">
                <span className="size-2 rounded-full" style={{ background: a.color }} />
                <span className="text-muted">{a.name}</span>
                <Money value={ledger.balances.get(a.id) ?? 0} className="font-medium" />
              </Link>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col p-6">
          <p className="flex items-center gap-2 text-sm text-muted"><CreditCard className="size-4" />Cartões de crédito</p>
          <div className="mt-4 space-y-3 text-sm">
            <Row label="Faturas em aberto" tip="Fatura atual + faturas fechadas ainda não pagas." value={<Money value={invoicesDue} className="font-semibold" />} />
            <Row label="Compromissos futuros" tip="Parcelas já lançadas em faturas futuras." value={<Money value={futureCommitments} className="font-semibold" />} />
            <Row label="Limite disponível" value={<Money value={availableCredit} tone="income" className="font-semibold" />} />
          </div>
          {filtered && !cardsView.length && <p className="mt-3 text-xs text-muted">Nenhum cartão é pago pelas contas selecionadas.</p>}
          {totalLimit > 0 && (
            <div className="mt-auto pt-5">
              <Progress value={limitUse} />
              <p className="mt-1.5 text-xs text-muted">{pct(limitUse)} do limite total em uso</p>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label={`Receitas · ${period.label.toLowerCase()}`} value={s.income} icon={ArrowDownLeft} tone="income"><Delta now={s.income} prev={p.income} /></Kpi>
        <Kpi label={`Despesas · ${period.label.toLowerCase()}`} value={s.expense} icon={ArrowUpRight}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>Débito <Money value={s.debit} className="text-fg" /></span>
            <span>Crédito <Money value={s.credit} className="text-fg" /></span>
          </div>
          <div className="mt-1"><Delta now={s.expense} prev={p.expense} invert /></div>
        </Kpi>
        <Kpi label="Resultado do período" value={s.net} icon={Scale} tone={s.net >= 0 ? 'income' : 'expense'}>
          <span className="text-xs text-muted">{s.income ? `${pct(Math.max(0, s.net) / s.income)} da receita poupada` : 'Receitas − despesas'}</span>
        </Kpi>
      </div>

      {inv && inv.data.investments.length > 0 && (() => {
        const assets = ledger.totalBalance + inv.value;
        const netWorth = assets - ledger.invoicesDue - ledger.futureCommitments;
        const evo = inv.months.slice(-6).map((m) => ({ key: m.key, worth: m.end, balance: inv.netFlowsUntil(m.key + '-31') }));
        return (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <p className="text-xs text-muted">Patrimônio financeiro</p>
              <Money value={assets} className="mt-1 block text-2xl font-semibold" />
              <div className="mt-3 space-y-1 text-xs text-muted">
                <p className="flex justify-between"><span>Contas e dinheiro (disponível)</span><Money value={ledger.totalBalance} className="text-fg" /></p>
                <p className="flex justify-between"><span>Investimentos ({assets > 0 ? pct(inv.value / assets) : '—'})</span><Money value={inv.value} className="text-fg" /></p>
                <p className="flex justify-between"><span>− Faturas e parcelas futuras</span><Money value={-(ledger.invoicesDue + ledger.futureCommitments)} className="text-fg" /></p>
                <p className="flex justify-between border-t border-line pt-1 font-medium text-fg"><span>Patrimônio líquido</span><Money value={netWorth} /></p>
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Investimentos" subtitle={<>Rendimentos no mês <Money value={inv.incomeMonth} tone="income" /> · resultado <Money value={inv.result} tone={inv.result >= 0 ? 'income' : 'expense'} /></>}
                action={<Link to="/investimentos" className="text-xs text-muted hover:text-fg">Abrir</Link>} />
              <div className="px-3 pb-3"><TrendArea data={evo as never} height={150} series={[{ key: 'worth', name: 'Valor investido', color: 'var(--accent)' }, { key: 'balance', name: 'Aportado líquido', color: '#64748b' }]} /></div>
            </Card>
          </div>
        );
      })()}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title={chart === 'compare' ? 'Receitas × despesas' : chart === 'flow' ? 'Gastos por mês: débito × crédito' : 'Evolução do saldo'}
            action={<Segmented className="w-56 max-sm:w-44" value={chart} onChange={setChart} options={[{ value: 'compare', label: 'Mensal' }, { value: 'flow', label: 'Fluxo' }, { value: 'balance', label: 'Saldo' }]} />} />
          <div className="px-3 pb-4">
            {chart === 'compare' && <IncomeExpenseBars data={series} />}
            {chart === 'flow' && <StackedBars data={series as never} bars={[{ key: 'debit', name: 'Débito', color: '#38bdf8' }, { key: 'credit', name: 'Crédito', color: '#a78bfa' }]} />}
            {chart === 'balance' && <TrendArea data={series} series={[{ key: 'balance', name: 'Saldo em contas', color: 'var(--accent)' }, { key: 'worth', name: 'Patrimônio líquido', color: '#38bdf8' }]} />}
          </div>
        </Card>
        <Card>
          <CardHeader title="Despesas por categoria" subtitle={period.label} icon={PieIcon} />
          {view.cats.length ? (
            <div className="px-5 pb-5">
              <Donut items={view.cats} height={180} />
              <ul className="mt-4 space-y-2">
                {view.cats.map((c) => (
                  <li key={c.name} className="flex items-center gap-2 text-xs">
                    <span className="size-2 rounded-full" style={{ background: c.color }} />
                    <span className="flex-1 truncate text-muted">{c.name}</span>
                    <Money value={c.value} className="font-medium" />
                  </li>
                ))}
              </ul>
            </div>
          ) : <EmptyState icon={PieIcon} title="Sem despesas no período" />}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Últimas transações" action={<Link to="/transacoes" className="text-xs text-muted hover:text-fg">Ver todas</Link>} />
          {recent.length ? <div className="divide-y divide-line pb-2">{recent.map((t) => <TxRow key={t.id} t={t} ledger={ledger} onClick={() => openTx(t)} />)}</div>
            : <EmptyState icon={Wallet} title="Nenhuma transação ainda" action={<Button variant="primary" icon={Plus} onClick={() => openTx()}>Nova transação</Button>} />}
        </Card>
        <Card>
          <CardHeader title="Próximos vencimentos" subtitle="Próximos 30 dias" icon={CalendarClock} />
          {ledger.upcoming.length ? (
            <ul className="divide-y divide-line pb-2">
              {ledger.upcoming.slice(0, 8).map((u, i) => (
                <li key={i}>
                  <Link to={u.href} className="flex items-center gap-3 px-5 py-2.5 hover:bg-surface-2/50">
                    <span className="w-12 shrink-0 text-xs text-muted">{fmtDayMonth(u.date)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{u.title}</span>
                    <Money value={u.kind === 'income' ? u.amount : -u.amount} tone={u.kind === 'income' ? 'income' : undefined} signed className="text-sm font-medium" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={CalendarClock} title="Nada vencendo em breve" />}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Cartões" icon={CreditCard} action={<Link to="/cartoes" className="text-xs text-muted hover:text-fg">Gerenciar</Link>} />
          <div className="space-y-4 px-5 pb-5">
            {cardsView.length === 0 && <p className="text-sm text-muted">{filtered ? 'Nenhum cartão pago pelas contas selecionadas.' : 'Nenhum cartão cadastrado.'}</p>}
            {cardsView.map((c) => (
              <Link key={c.card.id} to={`/faturas?cartao=${c.card.id}`} className="block">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2"><span className="h-3 w-5 rounded-[3px]" style={{ background: c.card.color }} />{c.card.name}</span>
                  {c.toPay.length
                    ? <span className="text-xs text-muted">A pagar <Money value={c.toPay.reduce((s, i) => s + i.remaining, 0)} className="font-medium text-warn" /></span>
                    : <span className="text-xs text-muted">Fatura atual <Money value={c.current.total} className="font-medium text-fg" /></span>}
                </div>
                <Progress value={c.pct} className="mt-2" />
                <p className="mt-1 text-xs text-muted">Disponível <Money value={c.available} /> de <Money value={c.card.credit_limit} /></p>
              </Link>
            ))}
          </div>
        </Card>
        <Card>
          <CardHeader title="Orçamento do mês" icon={PieIcon} action={<Link to="/orcamentos" className="text-xs text-muted hover:text-fg">Ajustar</Link>} />
          <div className="space-y-3 px-5 pb-5">
            {ledger.overallBudget > 0 && (
              <div>
                <div className="flex justify-between text-sm"><span>Geral</span><span className="text-xs text-muted"><Money value={ledger.monthSummary.expense} /> / <Money value={ledger.overallBudget} /></span></div>
                <Progress value={ledger.monthSummary.expense / ledger.overallBudget} className="mt-2" />
              </div>
            )}
            {ledger.budgetRows.slice(0, 4).map((b) => (
              <div key={b.category.id}>
                <div className="flex justify-between text-sm"><span>{b.category.name}</span><span className="text-xs text-muted">{pct(b.pct)}</span></div>
                <Progress value={b.pct} className="mt-2" />
              </div>
            ))}
            {!ledger.overallBudget && !ledger.budgetRows.length && <p className="text-sm text-muted">Defina limites para acompanhar seus gastos.</p>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Metas" icon={Target} action={<Link to="/metas" className="text-xs text-muted hover:text-fg">Ver metas</Link>} />
          <div className="space-y-3 px-5 pb-5">
            {ledger.goalsView.length === 0 && <p className="text-sm text-muted">Crie uma meta para começar a guardar.</p>}
            {ledger.goalsView.slice(0, 4).map(({ goal, saved }) => (
              <div key={goal.id}>
                <div className="flex justify-between text-sm"><span className="truncate">{goal.name}</span><span className="text-xs text-muted">{pct(saved / goal.target_amount)}</span></div>
                <Progress value={saved / goal.target_amount} color={goal.color} className="mt-2" />
                <p className="mt-1 text-xs text-muted"><Money value={saved} /> de <Money value={goal.target_amount} /></p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {ledger.alerts.length > 0 && (
        <Card>
          <CardHeader title="Alertas" icon={AlertCircle} />
          <div className="grid gap-2 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
            {ledger.alerts.map((a) => (
              <Link key={a.id} to={a.href} className="flex items-start gap-3 rounded-xl border border-line px-3 py-2.5 transition hover:bg-surface-2/50">
                <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', a.level === 'danger' ? 'bg-danger' : a.level === 'warn' ? 'bg-warn' : 'bg-muted')} />
                <span className="min-w-0"><span className="block truncate text-sm">{a.title}</span><span className="block text-xs text-muted">{a.detail}</span></span>
                {a.level === 'danger' && <Badge tone="danger" className="ml-auto">Atenção</Badge>}
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
