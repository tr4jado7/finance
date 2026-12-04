import { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, History, Pencil, Plus, Target, Trash2, Trophy } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, ColorPicker, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, Money, MoneyInput, PageHeader, PageSkeleton, Progress, Segmented, Select, Textarea, confirm, toast, useForm } from '../components/ui.tsx';
import { IconPicker, iconOf } from '../components/icons.tsx';
import { centsToInput, fmtDate, pct } from '../lib/format.ts';
import { parseMoney, todayISO, type Goal } from '../../shared/finance.ts';

function monthsUntil(from: string, to: string) {
  return (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
}

export default function Goals() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const [editing, setEditing] = useState<Partial<Goal> | null>(null);
  const [moving, setMoving] = useState<{ goal: Goal; mode: 'in' | 'out' } | null>(null);
  const [history, setHistory] = useState<number | null>(null);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;

  const remove = async (g: Goal) => {
    if (await confirm({ title: 'Excluir meta?', message: `A meta "${g.name}" e todo o histórico de contribuições serão excluídos.`, confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/goals/${g.id}`, undefined, 'Meta excluída');
  };
  const removeContribution = async (id: number) => {
    if (await confirm({ title: 'Excluir registro?', message: 'Esta contribuição/retirada será removida do histórico.', confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/contributions/${id}`, undefined, 'Registro excluído');
  };

  return (
    <div>
      <PageHeader title="Metas" subtitle={<>Total guardado <Money value={ledger.totalSaved} className="font-medium text-fg" /></>}
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Nova meta</Button>} />
      {ledger.goalsView.length === 0 ? (
        <Card><EmptyState icon={Target} title="Nenhuma meta ainda" text="Reserva de emergência, viagem, um computador novo… Defina um objetivo e acompanhe o progresso." action={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Criar meta</Button>} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {ledger.goalsView.map(({ goal: g, saved }) => {
            const Icon = iconOf(g.icon);
            const p = saved / g.target_amount;
            const left = Math.max(0, g.target_amount - saved);
            const months = g.target_date ? monthsUntil(ledger.today, g.target_date) : 0;
            const contributions = data.contributions.filter((c) => c.goal_id === g.id);
            return (
              <Card key={g.id} className="flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl" style={{ background: g.color + '22', color: g.color }}><Icon className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{g.name}</p>
                    <p className="truncate text-xs text-muted">{g.description || (g.account_id ? ledger.accById.get(g.account_id)?.name : 'Sem conta vinculada')}</p>
                  </div>
                  {p >= 1 && <Badge tone="accent"><Trophy className="size-3" />Concluída</Badge>}
                </div>
                <div className="mt-5 flex items-end justify-between">
                  <Money value={saved} className="text-2xl font-semibold tracking-tight" />
                  <span className="text-sm font-medium" style={{ color: g.color }}>{pct(Math.min(p, 1))}</span>
                </div>
                <Progress value={p} color={g.color} className="mt-2 h-2" />
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted">
                  <span>Objetivo <Money value={g.target_amount} className="text-fg" /></span>
                  <span className="text-right">Falta <Money value={left} className="text-fg" /></span>
                  {g.target_date && <span>Até {fmtDate(g.target_date)}</span>}
                  {g.target_date && left > 0 && <span className="text-right">{months > 0 ? <><Money value={Math.ceil(left / months)} className="text-fg" />/mês</> : <span className="text-warn">prazo atingido</span>}</span>}
                </div>
                {history === g.id && (
                  <div className="mt-4 max-h-48 space-y-1 overflow-y-auto border-t border-line pt-3">
                    {contributions.length === 0 && <p className="text-xs text-muted">Sem registros.</p>}
                    {contributions.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-xs">
                        <span className="w-20 text-muted">{fmtDate(c.date)}</span>
                        <span className="flex-1 truncate text-muted">{c.note}</span>
                        <Money value={c.amount} signed tone={c.amount > 0 ? 'income' : 'expense'} />
                        <IconButton icon={Trash2} label="Excluir registro" className="size-6" onClick={() => removeContribution(c.id)} />
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex-1" />
                <div className="mt-4 flex items-center gap-1 border-t border-line pt-3">
                  <Button size="sm" variant="ghost" icon={ArrowDownToLine} onClick={() => setMoving({ goal: g, mode: 'in' })}>Guardar</Button>
                  <Button size="sm" variant="ghost" icon={ArrowUpFromLine} onClick={() => setMoving({ goal: g, mode: 'out' })} disabled={saved <= 0}>Retirar</Button>
                  <div className="ml-auto flex">
                    <IconButton icon={History} label="Histórico" onClick={() => setHistory(history === g.id ? null : g.id)} />
                    <IconButton icon={Pencil} label="Editar" onClick={() => setEditing(g)} />
                    <IconButton icon={Trash2} label="Excluir" className="hover:text-danger" onClick={() => remove(g)} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <GoalModal goal={editing} onClose={() => setEditing(null)} />
      <MoveModal state={moving} saved={moving ? ledger.goalSaved.get(moving.goal.id) ?? 0 : 0} onClose={() => setMoving(null)} />
    </div>
  );
}

function GoalModal({ goal, onClose }: { goal: Partial<Goal> | null; onClose: () => void }) {
  const { data } = useLedger();
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({
    name: goal?.name ?? '', target: goal?.target_amount ? centsToInput(goal.target_amount) : '', start: goal?.start_date ?? todayISO(),
    end: goal?.target_date ?? '', account: goal?.account_id ?? null as number | null, description: goal?.description ?? '',
    color: goal?.color ?? '#22c55e', icon: goal?.icon ?? 'target',
  }), goal);
  const save = () => submit(async () => {
    const target = parseMoney(form.target);
    if (!target) throw new Error('Informe o valor objetivo');
    const body = { name: form.name, target_amount: target, start_date: form.start, target_date: form.end || null, account_id: form.account, description: form.description, color: form.color, icon: form.icon };
    if (goal?.id) await action('PUT', `/goals/${goal.id}`, body, 'Meta atualizada');
    else await action('POST', '/goals', body, 'Meta criada');
    onClose();
  });
  return (
    <Modal open={!!goal} onClose={onClose} title={goal?.id ? 'Editar meta' : 'Nova meta'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome"><Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Reserva de emergência" /></Field>
          <Field label="Valor objetivo"><MoneyInput value={form.target} onChange={(v) => set('target', v)} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Início"><Input type="date" value={form.start} onChange={(e) => set('start', e.target.value)} /></Field>
          <Field label="Data desejada"><Input type="date" value={form.end} onChange={(e) => set('end', e.target.value)} /></Field>
          <Field label="Conta vinculada">
            <Select value={form.account ?? ''} onChange={(e) => set('account', Number(e.target.value) || null)}>
              <option value="">Nenhuma</option>
              {data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.institution}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Descrição"><Textarea value={form.description} onChange={(e) => set('description', e.target.value)} className="min-h-14" /></Field>
        <Field label="Cor"><ColorPicker value={form.color} onChange={(v) => set('color', v)} /></Field>
        <Field label="Ícone"><IconPicker value={form.icon} onChange={(v) => set('icon', v)} color={form.color} /></Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function MoveModal({ state, saved, onClose }: { state: { goal: Goal; mode: 'in' | 'out' } | null; saved: number; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({ mode: state?.mode ?? 'in', value: '', date: todayISO(), note: '' }), state);
  const save = () => submit(async () => {
    const v = parseMoney(form.value);
    if (!v || v <= 0) throw new Error('Informe um valor maior que zero');
    await action('POST', `/goals/${state!.goal.id}/contributions`, { amount: form.mode === 'in' ? v : -v, date: form.date, note: form.note }, form.mode === 'in' ? 'Contribuição registrada' : 'Retirada registrada');
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title={state?.goal.name ?? ''} subtitle="Registro de progresso da meta (não movimenta suas contas)." size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Registrar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <Segmented value={form.mode} onChange={(v) => set('mode', v)} options={[{ value: 'in', label: 'Guardar', icon: ArrowDownToLine }, { value: 'out', label: 'Retirar', icon: ArrowUpFromLine }]} />
        <MoneyInput large value={form.value} onChange={(v) => set('value', v)} aria-label="Valor" />
        {form.mode === 'out' && <p className="text-xs text-muted">Disponível na meta: <Money value={saved} /></p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data"><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Observação"><Input value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={300} /></Field>
        </div>
        <FormError error={error} />
      </form>
    </Modal>
  );
}
