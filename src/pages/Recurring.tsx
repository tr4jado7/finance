import { useMemo, useState } from 'react';
import { CalendarClock, Check, CreditCard, Landmark, Pause, Pencil, Play, Plus, Repeat, Sparkles, Trash2, X } from 'lucide-react';
import { detectRecurrences, type RecurrenceSuggestion } from '../../shared/recurrence.ts';
import { toast } from '../components/ui.tsx';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, Money, MoneyInput, PageHeader, PageSkeleton, Segmented, Select, confirm, useForm } from '../components/ui.tsx';
import { CategoryIcon } from '../components/icons.tsx';
import { AccountFilter, useAccountSelection } from '../components/AccountFilter.tsx';
import { FREQUENCIES, centsToInput, fmtDate, fmtDayMonth } from '../lib/format.ts';
import { addDays, parseMoney, todayISO, upcomingOccurrences, nextOccurrenceAfter, type Frequency, type Recurring as R } from '../../shared/finance.ts';

const monthly = (r: R) => ({ weekly: r.amount * 52 / 12, biweekly: r.amount * 26 / 12, monthly: r.amount, yearly: r.amount / 12, custom: r.amount * 30.44 / (r.interval_days || 30) })[r.frequency];

export default function Recurring() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const [editing, setEditing] = useState<Partial<R> | null>(null);
  const [detecting, setDetecting] = useState(false);
  const upcoming = useMemo(() => {
    if (!data) return [];
    const to = addDays(todayISO(), 45);
    return data.recurring.filter((r) => r.active).flatMap((r) => upcomingOccurrences(r, to, 10).map((d) => ({ d, r }))).sort((a, b) => a.d.localeCompare(b.d));
  }, [data]);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;

  const active = data.recurring.filter((r) => r.active);
  const mIn = active.filter((r) => r.type === 'income').reduce((s, r) => s + monthly(r), 0);
  const mOut = active.filter((r) => r.type === 'expense').reduce((s, r) => s + monthly(r), 0);
  const remove = async (r: R) => {
    if (await confirm({ title: 'Excluir recorrência?', message: `"${r.name}" deixará de gerar lançamentos. As transações já lançadas são mantidas.`, confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/recurring/${r.id}`, undefined, 'Recorrência excluída');
  };
  const toggle = (r: R) => action('PUT', `/recurring/${r.id}`, { ...r, active: r.active ? 0 : 1 }, r.active ? 'Recorrência pausada' : 'Recorrência reativada');

  return (
    <div className="space-y-4">
      <PageHeader title="Recorrências" subtitle="Lançamentos repetidos são criados automaticamente na data prevista, sem duplicar."
        actions={<>
          <Button icon={Sparkles} onClick={() => setDetecting(true)}>Detectar recorrências</Button>
          <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Nova recorrência</Button>
        </>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5"><p className="text-xs text-muted">Receitas fixas / mês</p><Money value={Math.round(mIn)} tone="income" className="mt-1 block text-xl font-semibold" /></Card>
        <Card className="p-5"><p className="text-xs text-muted">Despesas fixas / mês</p><Money value={Math.round(mOut)} className="mt-1 block text-xl font-semibold" /></Card>
        <Card className="p-5"><p className="text-xs text-muted">Sobra estimada / mês</p><Money value={Math.round(mIn - mOut)} tone={mIn - mOut >= 0 ? 'income' : 'expense'} className="mt-1 block text-xl font-semibold" /></Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Todas as recorrências" icon={Repeat} />
          {data.recurring.length === 0 ? (
            <EmptyState icon={Repeat} title="Nenhuma recorrência" text="Salário, aluguel, internet, streaming, academia…" action={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Adicionar</Button>} />
          ) : (
            <div className="divide-y divide-line pb-2">
              {data.recurring.map((r) => {
                const ended = r.end_date && r.next_date > r.end_date;
                return (
                  <div key={r.id} className={`flex items-center gap-3 px-5 py-3 ${r.active && !ended ? '' : 'opacity-50'}`}>
                    <CategoryIcon category={r.category_id ? ledger.catById.get(r.category_id) : null} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        {FREQUENCIES[r.frequency]}{r.frequency === 'custom' && ` (${r.interval_days} dias)`} ·
                        {r.card_id ? <><CreditCard className="size-3" />{ledger.cardById.get(r.card_id)?.name}</> : <><Landmark className="size-3" />{r.account_id && ledger.accById.get(r.account_id)?.name}</>}
                        {!r.active ? <Badge>Pausada</Badge> : ended ? <Badge>Encerrada</Badge> : <span>· próxima {fmtDate(r.next_date)}</span>}
                      </p>
                    </div>
                    <Money value={r.type === 'income' ? r.amount : -r.amount} signed tone={r.type === 'income' ? 'income' : undefined} className="text-sm font-semibold" />
                    <div className="flex">
                      <IconButton icon={r.active ? Pause : Play} label={r.active ? 'Pausar' : 'Reativar'} onClick={() => toggle(r)} />
                      <IconButton icon={Pencil} label="Editar" onClick={() => setEditing(r)} />
                      <IconButton icon={Trash2} label="Excluir" className="hover:text-danger" onClick={() => remove(r)} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Próximas movimentações" subtitle="Próximos 45 dias" icon={CalendarClock} />
          {upcoming.length === 0 ? <EmptyState icon={CalendarClock} title="Nada previsto" /> : (
            <ul className="divide-y divide-line pb-2">
              {upcoming.slice(0, 15).map(({ d, r }) => (
                <li key={`${r.id}${d}`} className="flex items-center gap-3 px-5 py-2.5">
                  <span className="w-12 shrink-0 text-xs text-muted">{fmtDayMonth(d)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                  <Money value={r.type === 'income' ? r.amount : -r.amount} signed tone={r.type === 'income' ? 'income' : undefined} className="text-sm" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <RecurringModal rec={editing} onClose={() => setEditing(null)} />
      <DetectModal open={detecting} onClose={() => setDetecting(false)} />
    </div>
  );
}

function RecurringModal({ rec, onClose }: { rec: Partial<R> | null; onClose: () => void }) {
  const { data } = useLedger();
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({
    name: rec?.name ?? '', type: (rec?.type ?? 'expense') as 'income' | 'expense', amount: rec?.amount ? centsToInput(rec.amount) : '',
    category: rec?.category_id ?? null as number | null, method: (rec?.card_id ? 'card' : 'account') as 'account' | 'card',
    account: rec?.account_id ?? data?.accounts[0]?.id ?? null as number | null, card: rec?.card_id ?? data?.cards[0]?.id ?? null as number | null,
    frequency: (rec?.frequency ?? 'monthly') as Frequency, interval: rec?.interval_days ?? 30,
    start: rec?.start_date ?? todayISO(), next: rec?.next_date ?? '', end: rec?.end_date ?? '',
  }), rec);
  const isCard = form.type === 'expense' && form.method === 'card';
  const suggestedNext = form.start >= todayISO() ? form.start : nextOccurrenceAfter({ start_date: form.start, frequency: form.frequency, interval_days: form.interval }, addDays(todayISO(), -1));
  const save = () => submit(async () => {
    const amount = parseMoney(form.amount);
    if (!amount) throw new Error('Informe o valor');
    const body = {
      name: form.name, type: form.type, amount, category_id: form.category, account_id: isCard ? null : form.account, card_id: isCard ? form.card : null,
      frequency: form.frequency, interval_days: form.frequency === 'custom' ? Number(form.interval) : null,
      start_date: form.start, next_date: form.next || null, end_date: form.end || null, active: rec?.active ?? 1,
    };
    if (rec?.id) await action('PUT', `/recurring/${rec.id}`, body, 'Recorrência atualizada');
    else await action('POST', '/recurring', body, 'Recorrência criada');
    onClose();
  });
  return (
    <Modal open={!!rec} onClose={onClose} title={rec?.id ? 'Editar recorrência' : 'Nova recorrência'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <Segmented value={form.type} onChange={(v) => { set('type', v); set('category', null); }} options={[{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }]} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome"><Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Aluguel" /></Field>
          <Field label="Valor"><MoneyInput value={form.amount} onChange={(v) => set('amount', v)} /></Field>
        </div>
        <Field label="Categoria">
          <Select value={form.category ?? ''} onChange={(e) => set('category', Number(e.target.value) || null)}>
            <option value="">Sem categoria</option>
            {data?.categories.filter((c) => c.kind === form.type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        {form.type === 'expense' && data?.cards.length ? (
          <Segmented value={form.method} onChange={(v) => set('method', v)} options={[{ value: 'account', label: 'Conta', icon: Landmark }, { value: 'card', label: 'Cartão de crédito', icon: CreditCard }]} />
        ) : null}
        {isCard ? (
          <Field label="Cartão"><Select value={form.card ?? ''} onChange={(e) => set('card', Number(e.target.value) || null)}>{data?.cards.map((c) => <option key={c.id} value={c.id}>{c.issuer} {c.name}</option>)}</Select></Field>
        ) : (
          <Field label="Conta"><Select value={form.account ?? ''} onChange={(e) => set('account', Number(e.target.value) || null)}>{data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.institution}</option>)}</Select></Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Frequência">
            <Select value={form.frequency} onChange={(e) => set('frequency', e.target.value as Frequency)}>
              {Object.entries(FREQUENCIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          {form.frequency === 'custom' && <Field label="A cada (dias)"><Input type="number" min={1} max={3650} value={form.interval} onChange={(e) => set('interval', Number(e.target.value))} /></Field>}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Data inicial"><Input type="date" value={form.start} onChange={(e) => set('start', e.target.value)} /></Field>
          <Field label="Próxima ocorrência" hint={!form.next ? `Automática: ${fmtDate(suggestedNext)}` : undefined}><Input type="date" value={form.next} onChange={(e) => set('next', e.target.value)} /></Field>
          <Field label="Data final (opcional)"><Input type="date" value={form.end} onChange={(e) => set('end', e.target.value)} /></Field>
        </div>
        <p className="text-xs text-muted">Na data de cada ocorrência o lançamento é criado automaticamente. Datas passadas não são lançadas retroativamente, a menos que você escolha uma próxima ocorrência no passado.</p>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

const CONFIDENCE_TONE = { alta: 'accent', média: 'info', baixa: 'muted' } as const;

function DetectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, ledger } = useLedger();
  const action = useAction();
  const [done, setDone] = useState<Record<string, 'added' | 'ignored'>>({});
  const [edits, setEdits] = useState<Record<string, { name: string; amount: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const dismissed: string[] = useMemo(() => { try { return JSON.parse(data?.settings.recurring_dismissed || '[]'); } catch { return []; } }, [data?.settings.recurring_dismissed]);
  const found = useMemo(() => (open && data ? detectRecurrences(data.transactions, data.recurring, todayISO(), dismissed) : []),
    [open]);
  const accSel = useAccountSelection('fin.recAccounts', data?.accounts);
  const suggestions = accSel.filtered
    ? found.filter((s) => (s.card_id ? accSel.ids.has(ledger?.cardById.get(s.card_id)?.pay_account_id ?? 0) : accSel.ids.has(s.account_id ?? 0)))
    : found;
  if (!data || !ledger) return null;
  const edit = (s: RecurrenceSuggestion) => edits[s.key] ?? { name: s.name, amount: centsToInput(s.amount) };
  const setEdit = (s: RecurrenceSuggestion, patch: Partial<{ name: string; amount: string }>) => setEdits({ ...edits, [s.key]: { ...edit(s), ...patch } });

  const add = async (s: RecurrenceSuggestion) => {
    const e = edit(s);
    const amount = parseMoney(e.amount);
    if (!amount || amount <= 0) { toast('Valor inválido', 'error'); return; }
    setBusy(s.key);
    try {
      await action('POST', '/recurring', {
        name: e.name.trim() || s.name, type: s.type, amount, category_id: s.category_id, account_id: s.account_id, card_id: s.card_id,
        frequency: s.frequency, start_date: s.start_date, next_date: s.next_date, end_date: null, active: 1,
      }, `Recorrência "${e.name.trim() || s.name}" adicionada`);
      setDone({ ...done, [s.key]: 'added' });
    } catch (err) { toast((err as Error).message, 'error'); } finally { setBusy(null); }
  };
  const ignore = async (s: RecurrenceSuggestion) => {
    setBusy(s.key);
    try {
      await action('PUT', '/settings', { recurring_dismissed: JSON.stringify([...dismissed, s.key]) });
      setDone({ ...done, [s.key]: 'ignored' });
    } catch (err) { toast((err as Error).message, 'error'); } finally { setBusy(null); }
  };
  const pending = suggestions.filter((s) => !done[s.key]).length;

  return (
    <Modal open={open} onClose={() => { setDone({}); setEdits({}); onClose(); }} size="lg" title="Recorrências encontradas"
      subtitle={`Com base nos lançamentos dos últimos 6 meses · ${suggestions.length} encontrada(s)${suggestions.length ? `, ${pending} para revisar` : ''}${accSel.filtered ? ` (de ${found.length} em todas as contas)` : ''}`}
      footer={<Button variant="primary" onClick={() => { setDone({}); setEdits({}); onClose(); }}>Concluir</Button>}>
      {data.accounts.length > 1 && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-xs text-muted">Buscar em</span>
          <AccountFilter accounts={data.accounts} selected={accSel.selected} onChange={accSel.pick} />
        </div>
      )}
      {suggestions.length === 0 ? (
        <EmptyState icon={Sparkles} title="Nenhuma recorrência nova encontrada"
          text={accSel.filtered && found.length ? `Nada nas contas selecionadas. Há ${found.length} sugestão(ões) em outras contas.` : 'Nada se repete com regularidade nos últimos 6 meses além do que já está cadastrado (ou foi ignorado).'} />
      ) : (
        <div className="space-y-3">
          <p className="rounded-xl bg-surface-2/60 px-3 py-2 text-xs text-muted">
            Ao adicionar, os próximos lançamentos são criados automaticamente a partir da data indicada (nada retroativo).
            Se você também importa extratos, lançamentos de valor fixo são reconhecidos e não duplicam; os de <strong>valor variável</strong> podem duplicar.
          </p>
          {suggestions.map((s) => {
            const e = edit(s);
            const status = done[s.key];
            const src = s.card_id ? ledger.cardById.get(s.card_id) : s.account_id ? ledger.accById.get(s.account_id) : null;
            const cat = s.category_id ? ledger.catById.get(s.category_id) : null;
            return (
              <div key={s.key} className={`rounded-2xl border border-line p-4 transition ${status ? 'opacity-50' : ''}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <CategoryIcon category={cat} />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-[1fr_150px]">
                      <Input value={e.name} onChange={(ev) => setEdit(s, { name: ev.target.value })} disabled={!!status} aria-label="Nome da recorrência" />
                      <MoneyInput value={e.amount} onChange={(v) => setEdit(s, { amount: v })} disabled={!!status} aria-label="Valor" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <Badge tone={s.type === 'income' ? 'accent' : 'muted'}>{s.type === 'income' ? 'Receita' : 'Despesa'}</Badge>
                      <Badge>{FREQUENCIES[s.frequency]}</Badge>
                      <Badge tone={CONFIDENCE_TONE[s.confidence]}>Confiança {s.confidence}</Badge>
                      {s.variable && <Badge tone="warn">Valor variável</Badge>}
                      <span className="flex items-center gap-1">{s.card_id ? <CreditCard className="size-3" /> : <Landmark className="size-3" />}{src?.name ?? '—'}</span>
                      <span>· próxima {fmtDate(s.next_date)}</span>
                    </div>
                    <p className="text-xs text-muted">
                      {s.occurrences.length}x: {s.occurrences.slice(-6).map((o) => `${fmtDayMonth(o.date)} ${(o.amount / 100).toFixed(2).replace('.', ',')}`).join(' · ')}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2 sm:flex-col">
                    {status === 'added' ? <Badge tone="accent"><Check className="size-3" />Adicionada</Badge>
                      : status === 'ignored' ? <Badge><X className="size-3" />Ignorada</Badge>
                      : <>
                        <Button size="sm" variant="primary" icon={Check} loading={busy === s.key} onClick={() => add(s)}>Adicionar</Button>
                        <Button size="sm" variant="ghost" icon={X} disabled={busy === s.key} onClick={() => ignore(s)}>Ignorar</Button>
                      </>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
