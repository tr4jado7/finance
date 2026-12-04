import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, PieChart, Plus, Trash2 } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, FormError, IconButton, Modal, Money, MoneyInput, PageHeader, PageSkeleton, Progress, Select, confirm, useForm } from '../components/ui.tsx';
import { CategoryIcon } from '../components/icons.tsx';
import { centsToInput, monthLabel, pct } from '../lib/format.ts';
import { addMonthsKey, monthEnd, monthKey, parseMoney, summarize, todayISO, type Category } from '../../shared/finance.ts';

function level(p: number) {
  if (p > 1) return { tone: 'danger' as const, label: 'Ultrapassado' };
  if (p >= 1) return { tone: 'danger' as const, label: '100% atingido' };
  if (p >= 0.9) return { tone: 'warn' as const, label: '90% do limite' };
  if (p >= 0.7) return { tone: 'warn' as const, label: '70% do limite' };
  return null;
}

export default function Budgets() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const [month, setMonth] = useState(() => monthKey(todayISO()));
  const [editing, setEditing] = useState<{ category?: Category; overall?: boolean } | null>(null);

  const s = useMemo(() => (data ? summarize(data, `${month}-01`, monthEnd(month)) : null), [data, month]);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger || !s) return <ErrorState error={error} onRetry={refetch} />;

  const overall = Number(data.settings.overall_budget || 0);
  const budgeted = data.categories.filter((c) => c.kind === 'expense' && c.monthly_limit);
  const unbudgeted = data.categories.filter((c) => c.kind === 'expense' && !c.monthly_limit && (s.byCategory.get(c.id) ?? 0) > 0)
    .sort((a, b) => (s.byCategory.get(b.id) ?? 0) - (s.byCategory.get(a.id) ?? 0));
  const remove = async (c: Category) => {
    if (await confirm({ title: 'Remover limite?', message: `O limite mensal de ${c.name} será removido. As transações não são afetadas.`, confirmLabel: 'Remover', danger: true }))
      await action('PUT', `/categories/${c.id}`, { ...c, monthly_limit: null }, 'Limite removido');
  };
  const op = overall ? s.expense / overall : 0;
  const ol = level(op);

  return (
    <div className="space-y-4">
      <PageHeader title="Orçamentos" subtitle="Compras no cartão contam no mês da compra, mesmo antes de a fatura ser paga."
        actions={<>
          <div className="flex items-center rounded-xl border border-line">
            <IconButton icon={ChevronLeft} label="Mês anterior" onClick={() => setMonth(addMonthsKey(month, -1))} />
            <span className="w-28 text-center text-sm font-medium">{monthLabel(month, true)}</span>
            <IconButton icon={ChevronRight} label="Próximo mês" onClick={() => setMonth(addMonthsKey(month, 1))} />
          </div>
          <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Limite por categoria</Button>
        </>} />

      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Orçamento geral do mês</p>
            {overall ? (
              <p className="mt-1 text-3xl font-semibold tracking-tight"><Money value={s.expense} /> <span className="text-base font-normal text-muted">de <Money value={overall} /></span></p>
            ) : <p className="mt-1 text-sm text-muted">Nenhum limite geral definido.</p>}
          </div>
          <div className="flex items-center gap-2">
            {ol && <Badge tone={ol.tone}>{ol.label}</Badge>}
            <Button size="sm" icon={overall ? Pencil : Plus} onClick={() => setEditing({ overall: true })}>{overall ? 'Editar' : 'Definir limite geral'}</Button>
            {overall > 0 && <IconButton icon={Trash2} label="Remover limite geral" onClick={async () => {
              if (await confirm({ title: 'Remover limite geral?', message: 'O orçamento geral mensal será removido.', confirmLabel: 'Remover', danger: true }))
                await action('PUT', '/settings', { overall_budget: '' }, 'Limite removido');
            }} />}
          </div>
        </div>
        {overall > 0 && (
          <>
            <Progress value={op} className="mt-5 h-2" />
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span className="text-muted">Usado <span className="text-fg">{pct(op)}</span></span>
              <span className="text-muted">Restante <Money value={overall - s.expense} tone={overall - s.expense < 0 ? 'expense' : 'income'} /></span>
              <span className="text-muted">Débito <Money value={s.debit} className="text-fg" /> · Crédito <Money value={s.credit} className="text-fg" /></span>
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHeader title="Por categoria" icon={PieChart} />
        {budgeted.length === 0 ? (
          <EmptyState icon={PieChart} title="Nenhum limite por categoria" text="Ex.: Alimentação R$ 800, Transporte R$ 500." action={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Definir limite</Button>} />
        ) : (
          <div className="divide-y divide-line pb-2">
            {budgeted.map((c) => {
              const spent = Math.max(0, s.byCategory.get(c.id) ?? 0);
              const p = spent / c.monthly_limit!;
              const l = level(p);
              return (
                <div key={c.id} className="flex items-center gap-4 px-5 py-4">
                  <CategoryIcon category={c} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{c.name}</span>
                      {l && <Badge tone={l.tone}>{l.label}</Badge>}
                    </div>
                    <Progress value={p} className="mt-2" />
                    <p className="mt-1.5 text-xs text-muted">
                      <Money value={spent} className="text-fg" /> de <Money value={c.monthly_limit!} /> · {p <= 1 ? <>restam <Money value={c.monthly_limit! - spent} /></> : <>excedeu <Money value={spent - c.monthly_limit!} className="text-danger" /></>}
                    </p>
                  </div>
                  <span className="num w-12 text-right text-sm text-muted">{pct(p)}</span>
                  <IconButton icon={Pencil} label="Editar limite" onClick={() => setEditing({ category: c })} />
                  <IconButton icon={Trash2} label="Remover limite" className="hover:text-danger" onClick={() => remove(c)} />
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {unbudgeted.length > 0 && (
        <Card>
          <CardHeader title="Gastos sem limite definido" subtitle={monthLabel(month, true)} />
          <div className="divide-y divide-line pb-2">
            {unbudgeted.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                <CategoryIcon category={c} size="sm" />
                <span className="flex-1 text-sm">{c.name}</span>
                <Money value={s.byCategory.get(c.id) ?? 0} className="text-sm font-medium" />
                <Button size="sm" variant="ghost" onClick={() => setEditing({ category: c })}>Definir limite</Button>
              </div>
            ))}
          </div>
        </Card>
      )}
      <BudgetModal state={editing} overall={overall} onClose={() => setEditing(null)} />
    </div>
  );
}

function BudgetModal({ state, overall, onClose }: { state: { category?: Category; overall?: boolean } | null; overall: number; onClose: () => void }) {
  const { data } = useLedger();
  const action = useAction();
  const options = data?.categories.filter((c) => c.kind === 'expense' && (!c.monthly_limit || c.id === state?.category?.id)) ?? [];
  const { form, set, error, saving, submit } = useForm(() => ({
    category: state?.category?.id ?? options[0]?.id ?? 0,
    value: state?.overall ? (overall ? centsToInput(overall) : '') : state?.category?.monthly_limit ? centsToInput(state.category.monthly_limit) : '',
  }), state);
  const save = () => submit(async () => {
    const v = parseMoney(form.value);
    if (!v || v <= 0) throw new Error('Informe um valor maior que zero');
    if (state?.overall) await action('PUT', '/settings', { overall_budget: String(v) }, 'Orçamento geral salvo');
    else {
      const c = data?.categories.find((x) => x.id === Number(form.category));
      if (!c) throw new Error('Escolha uma categoria');
      await action('PUT', `/categories/${c.id}`, { ...c, monthly_limit: v }, 'Limite salvo');
    }
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title={state?.overall ? 'Orçamento geral mensal' : 'Limite mensal por categoria'} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        {!state?.overall && (
          <Field label="Categoria">
            <Select value={form.category} onChange={(e) => set('category', Number(e.target.value))} disabled={!!state?.category}>
              {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Limite por mês"><MoneyInput large value={form.value} onChange={(v) => set('value', v)} /></Field>
        <p className="text-xs text-muted">Você recebe alertas ao atingir 70%, 90% e 100% do limite.</p>
        <FormError error={error} />
      </form>
    </Modal>
  );
}
