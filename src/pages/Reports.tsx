import { useMemo, useState } from 'react';
import { BarChart3, Download, Layers, Repeat, TrendingUp, ArrowUpRight, CreditCard } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { usePeriod } from '../lib/period.tsx';
import { Card, CardHeader, EmptyState, ErrorState, Money, PageHeader, PageSkeleton, Segmented, Button } from '../components/ui.tsx';
import { IncomeExpenseBars, StackedBars, TrendArea } from '../components/charts.tsx';
import { CategoryIcon } from '../components/icons.tsx';
import { addMonthsKey, monthKey, monthlySeries, summarize, invoiceKeyFor, othersShare, ownAmount } from '../../shared/finance.ts';
import { csvMoney, downloadFile, fmtDate, monthLabel, pct, toCSV } from '../lib/format.ts';

export default function Reports() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const period = usePeriod();
  const [invView, setInvView] = useState<'past' | 'future'>('past');

  const r = useMemo(() => {
    if (!data || !ledger) return null;
    const s = summarize(data, period.from, period.to);
    const endKey = monthKey(period.to < ledger.today ? period.to : ledger.today);
    let startKey = monthKey(period.from);
    if (startKey > addMonthsKey(endKey, -5)) startKey = addMonthsKey(endKey, -5);
    const series = monthlySeries(data, startKey, endKey, ledger.today);

    const cats = [...s.byCategory.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ cat: id ? ledger.catById.get(id) ?? null : null, v }));
    const incomes = [...s.incomeByCategory.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => ({ cat: id ? ledger.catById.get(id) ?? null : null, v }));
    const inRange = data.transactions.filter((t) => t.date >= period.from && t.date <= period.to);
    const top = inRange.filter((t) => t.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 10);

    const byMethod = new Map<string, { name: string; color: string; v: number }>();
    const shares = othersShare(data);
    for (const t of inRange) {
      if (t.type !== 'expense' && t.type !== 'refund') continue;
      const v = t.type === 'expense' ? ownAmount(t, shares) : -t.amount;
      const key = t.card_id ? `c${t.card_id}` : `a${t.account_id}`;
      const src = t.card_id ? ledger.cardById.get(t.card_id) : t.account_id ? ledger.accById.get(t.account_id) : null;
      const e = byMethod.get(key) ?? { name: src ? (t.card_id ? `Cartão ${src.name}` : `${src.name} (débito)`) : '—', color: src?.color ?? '#71717a', v: 0 };
      e.v += v;
      byMethod.set(key, e);
    }

    const invRows = (pred: (key: string, current: string) => boolean) => {
      const m = new Map<string, Record<string, number | string>>();
      for (const c of ledger.cards) {
        const current = invoiceKeyFor(ledger.today, c.card.closing_day, c.card.due_day);
        for (const inv of c.invoices) if (pred(inv.key, current) && inv.total) {
          const row = m.get(inv.key) ?? { key: inv.key };
          row[`c${c.card.id}`] = inv.total;
          m.set(inv.key, row);
        }
      }
      return [...m.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)));
    };
    const pastInv = invRows((k, cur) => k <= cur && k >= startKey);
    const futureInv = invRows((k, cur) => k > cur).slice(0, 12);
    const recurringExp = data.recurring.filter((x) => x.active && x.type === 'expense');
    return { s, series, cats, incomes, top, byMethod: [...byMethod.values()].sort((a, b) => b.v - a.v), pastInv, futureInv, recurringExp };
  }, [data, ledger, period.from, period.to]);

  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger || !r) return <ErrorState error={error} onRetry={refetch} />;
  const { s, series } = r;
  const cardBars = ledger.cards.map((c) => ({ key: `c${c.card.id}`, name: c.card.name, color: c.card.color }));

  const exportReport = () => downloadFile(`relatorio-mensal-${period.from}-a-${period.to}.csv`, toCSV([
    ['Mês', 'Receitas', 'Despesas', 'Débito', 'Crédito', 'Resultado', 'Saldo em contas', 'Dívida cartões', 'Patrimônio líquido'],
    ...series.map((m) => [monthLabel(m.key, true), csvMoney(m.income), csvMoney(m.expense), csvMoney(m.debit), csvMoney(m.credit), csvMoney(m.net), csvMoney(m.balance), csvMoney(m.debt), csvMoney(m.worth)]),
    [], ['Categoria', 'Gasto no período'], ...r.cats.map((c) => [c.cat?.name ?? 'Sem categoria', csvMoney(c.v)]),
  ]));

  return (
    <div className="space-y-4">
      <PageHeader title="Relatórios" subtitle={`${period.label} · ${fmtDate(period.from)} a ${fmtDate(period.to)}`} actions={<Button icon={Download} onClick={exportReport}>Exportar relatório</Button>} />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="p-5"><p className="text-xs text-muted">Receitas</p><Money value={s.income} tone="income" className="mt-1 block text-xl font-semibold" /></Card>
        <Card className="p-5"><p className="text-xs text-muted">Despesas</p><Money value={s.expense} className="mt-1 block text-xl font-semibold" /></Card>
        <Card className="p-5"><p className="text-xs text-muted">Resultado</p><Money value={s.net} tone={s.net >= 0 ? 'income' : 'expense'} className="mt-1 block text-xl font-semibold" /></Card>
        <Card className="p-5"><p className="text-xs text-muted">Taxa de poupança</p><p className="num mt-1 text-xl font-semibold">{s.income ? pct(s.net / s.income) : '—'}</p></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Receitas × despesas por mês" icon={BarChart3} />
          <div className="px-3 pb-4"><IncomeExpenseBars data={series} /></div>
        </Card>
        <Card>
          <CardHeader title="Evolução patrimonial" subtitle="Saldo em contas menos dívida de cartões" icon={TrendingUp} />
          <div className="px-3 pb-4"><TrendArea data={series} series={[{ key: 'balance', name: 'Saldo em contas', color: 'var(--accent)' }, { key: 'worth', name: 'Patrimônio líquido', color: '#38bdf8' }, { key: 'debt', name: 'Dívida cartões', color: 'var(--danger)' }]} /></div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Gastos por categoria" icon={Layers} />
          {r.cats.length === 0 ? <EmptyState icon={Layers} title="Sem despesas no período" /> : (
            <div className="space-y-3 px-5 pb-5">
              {r.cats.map(({ cat, v }) => (
                <div key={cat?.id ?? 0} className="flex items-center gap-3">
                  <CategoryIcon category={cat} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between text-sm"><span className="truncate">{cat?.name ?? 'Sem categoria'}</span><Money value={v} className="font-medium" /></div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${(v / r.cats[0].v) * 100}%`, background: cat?.color ?? '#71717a' }} /></div>
                  </div>
                  <span className="num w-10 text-right text-xs text-muted">{pct(v / s.expense)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Débito × crédito" subtitle={<>Débito <Money value={s.debit} /> ({s.expense ? pct(s.debit / s.expense) : '—'}) · Crédito <Money value={s.credit} /> ({s.expense ? pct(s.credit / s.expense) : '—'})</>} icon={CreditCard} />
          <div className="px-3"><StackedBars data={series as never} bars={[{ key: 'debit', name: 'Débito', color: '#38bdf8' }, { key: 'credit', name: 'Crédito', color: '#a78bfa' }]} height={200} /></div>
          <div className="space-y-2 px-5 pt-3 pb-5">
            <p className="text-xs font-medium text-muted">Por forma de pagamento</p>
            {r.byMethod.map((m) => (
              <div key={m.name} className="flex items-center gap-2 text-sm">
                <span className="size-2 rounded-full" style={{ background: m.color }} />
                <span className="flex-1 truncate">{m.name}</span><Money value={m.v} className="font-medium" />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title={invView === 'past' ? 'Evolução das faturas' : 'Compromissos futuros com parcelas'} icon={CreditCard}
          action={<Segmented className="w-56" value={invView} onChange={setInvView} options={[{ value: 'past', label: 'Histórico' }, { value: 'future', label: 'Futuro' }]} />} />
        <div className="px-3 pb-4">
          {(invView === 'past' ? r.pastInv : r.futureInv).length === 0
            ? <EmptyState icon={CreditCard} title={invView === 'past' ? 'Sem faturas no período' : 'Nenhuma parcela futura'} />
            : <StackedBars data={invView === 'past' ? r.pastInv : r.futureInv} bars={cardBars} height={240} />}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Maiores despesas" icon={ArrowUpRight} />
          {r.top.length === 0 ? <EmptyState icon={ArrowUpRight} title="Sem despesas no período" /> : (
            <div className="divide-y divide-line pb-2">
              {r.top.map((t, i) => (
                <div key={t.id} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="num w-5 text-xs text-muted">{i + 1}</span>
                  <CategoryIcon category={t.category_id ? ledger.catById.get(t.category_id) : null} size="sm" />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm" title={t.description}>{ledger.nameOf(t)}</p><p className="text-xs text-muted">{fmtDate(t.date)}{t.card_id ? ` · ${ledger.cardById.get(t.card_id)?.name}${t.installments > 1 ? ` em ${t.installments}x` : ''}` : ''}</p></div>
                  <Money value={t.amount} className="text-sm font-semibold" />
                </div>
              ))}
            </div>
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Receitas por categoria" />
            <div className="space-y-2 px-5 pb-5">
              {r.incomes.length === 0 && <p className="text-sm text-muted">Sem receitas no período.</p>}
              {r.incomes.map(({ cat, v }) => (
                <div key={cat?.id ?? 0} className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full" style={{ background: cat?.color ?? '#71717a' }} /><span className="flex-1 truncate">{cat?.name ?? 'Sem categoria'}</span><Money value={v} tone="income" /></div>
              ))}
            </div>
          </Card>
          <Card>
            <CardHeader title="Despesas recorrentes" icon={Repeat} />
            <div className="space-y-2 px-5 pb-5">
              {r.recurringExp.length === 0 && <p className="text-sm text-muted">Nenhuma despesa recorrente ativa.</p>}
              {r.recurringExp.map((x) => (
                <div key={x.id} className="flex items-center gap-2 text-sm"><span className="flex-1 truncate">{x.name}</span><Money value={x.amount} /></div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader title="Histórico mensal" subtitle="Receitas, despesas e saldo mês a mês" />
        <div className="overflow-x-auto px-2 pb-3">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="text-left text-xs text-muted">
              {['Mês', 'Receitas', 'Despesas', 'Resultado', 'Saldo em contas', 'Patrimônio'].map((h, i) => <th key={h} className={`px-3 py-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {[...series].reverse().map((m) => (
                <tr key={m.key}>
                  <td className="px-3 py-2.5">{monthLabel(m.key, true)}</td>
                  <td className="px-3 text-right"><Money value={m.income} tone="income" /></td>
                  <td className="px-3 text-right"><Money value={m.expense} /></td>
                  <td className="px-3 text-right"><Money value={m.net} tone={m.net >= 0 ? 'income' : 'expense'} /></td>
                  <td className="px-3 text-right"><Money value={m.balance} /></td>
                  <td className="px-3 text-right"><Money value={m.worth} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
