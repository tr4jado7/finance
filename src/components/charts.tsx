import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonthPoint } from '../../shared/finance.ts';
import { money, moneyCompact, monthLabel, pct } from '../lib/format.ts';

const axis = { stroke: 'var(--muted)', fontSize: 11, tickLine: false, axisLine: false } as const;

function TooltipBox({ active, payload, label, labelFormatter }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; labelFormatter?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-soft">
      {label && <p className="mb-1 font-medium">{labelFormatter ? labelFormatter(label) : label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-full" style={{ background: p.color }} />{p.name}
          <span className="money num ml-auto pl-3 font-medium text-fg">{money(p.value)}</span>
        </p>
      ))}
    </div>
  );
}
const tip = <Tooltip cursor={{ fill: 'var(--surface-2)', opacity: 0.6 }} content={<TooltipBox labelFormatter={(l) => monthLabel(l, true)} />} />;

export function IncomeExpenseBars({ data, height = 260 }: { data: MonthPoint[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} barGap={4} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="key" tickFormatter={(k) => monthLabel(k)} {...axis} />
        <YAxis tickFormatter={(v) => moneyCompact(v)} width={64} {...axis} />
        {tip}
        <Bar dataKey="income" name="Receitas" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={28} />
        <Bar dataKey="expense" name="Despesas" fill="var(--danger)" radius={[6, 6, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StackedBars({ data, bars, height = 260, xFormatter = (k: string) => monthLabel(k) }: { data: Record<string, number | string>[]; bars: { key: string; name: string; color: string }[]; height?: number; xFormatter?: (k: string) => string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="key" tickFormatter={xFormatter} {...axis} />
        <YAxis tickFormatter={(v) => moneyCompact(v)} width={64} {...axis} />
        {tip}
        {bars.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--muted)' }} />}
        {bars.map((b, i) => <Bar key={b.key} dataKey={b.key} name={b.name} stackId="s" fill={b.color} maxBarSize={32} radius={i === bars.length - 1 ? [6, 6, 0, 0] : 0} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendArea({ data, series, height = 260, xFormatter = (k: string) => monthLabel(k), labelFormatter = (l: string) => monthLabel(l, true) }:
  { data: MonthPoint[]; series: { key: keyof MonthPoint; name: string; color: string }[]; height?: number; xFormatter?: (k: string) => string; labelFormatter?: (l: string) => string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.25} /><stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey="key" tickFormatter={xFormatter} {...axis} />
        <YAxis tickFormatter={(v) => moneyCompact(v)} width={64} {...axis} />
        <Tooltip content={<TooltipBox labelFormatter={labelFormatter} />} />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--muted)' }} />}
        {series.map((s) => <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`} />)}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Donut({ items, height = 200 }: { items: { name: string; value: number; color: string }[]; height?: number }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={items} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="95%" paddingAngle={2} stroke="none">
            {items.map((i) => <Cell key={i.name} fill={i.color} />)}
          </Pie>
          <Tooltip content={({ active, payload }) => active && payload?.[0] ? (
            <div className="rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-soft">
              <p className="font-medium">{payload[0].name}</p>
              <p className="money num text-muted">{money(payload[0].value as number)} · {pct((payload[0].value as number) / total)}</p>
            </div>
          ) : null} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[11px] text-muted">Total</span>
        <span className="money num text-sm font-semibold">{money(total)}</span>
      </div>
    </div>
  );
}
