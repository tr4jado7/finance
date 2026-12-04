import { useMemo, useState } from 'react';
import { Check, Copy, CreditCard, HandCoins, Landmark, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, Money, PageHeader, PageSkeleton, Textarea, confirm, toast, useForm } from '../components/ui.tsx';
import { useTxModal } from '../components/TransactionModal.tsx';
import { fmtDate, money, monthLabel } from '../lib/format.ts';
import { chargeText, peopleView, repaymentSuggestions, type PersonView, type RepaymentSuggestion } from '../../shared/people.ts';
import type { Person, Tx } from '../../shared/finance.ts';

const IGNORED = 'fin.ignoredRepayments';
const UPCOMING_MAX = 6;
const readIgnored = () => new Set<string>(JSON.parse(localStorage.getItem(IGNORED) ?? '[]'));

export default function People() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const openTx = useTxModal();
  const [editing, setEditing] = useState<Partial<Person> | null>(null);
  const [ignored, setIgnored] = useState(readIgnored);
  const views = useMemo(() => (data && ledger ? peopleView(data, ledger.today) : []), [data, ledger]);
  const suggestions = useMemo(() => (data ? repaymentSuggestions(data, views).filter((s) => !ignored.has(`${s.tx.id}:${s.person.id}`)) : []), [data, views, ignored]);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;

  const total = views.reduce((s, v) => s + Math.max(0, v.balance), 0);
  const upcomingTotal = views.reduce((s, v) => s + v.upcoming, 0);
  const name = (t: Parameters<typeof ledger.nameOf>[0]) => ledger.nameOf(t);

  const accept = async (s: RepaymentSuggestion) => {
    const current = data.person_links?.filter((l) => l.transaction_id === s.tx.id) ?? [];
    const items = current.map((l) => ({ person_id: l.person_id, amount: l.amount + (l.person_id === s.person.id ? s.amount : 0) }));
    if (!current.some((l) => l.person_id === s.person.id)) items.push({ person_id: s.person.id, amount: s.amount });
    await action('PUT', `/transactions/${s.tx.id}/people`, { items }, `${money(s.amount)} abatido do que ${s.person.name} te deve`);
  };
  const ignore = (s: RepaymentSuggestion) => {
    const next = new Set(ignored).add(`${s.tx.id}:${s.person.id}`);
    localStorage.setItem(IGNORED, JSON.stringify([...next]));
    setIgnored(next);
  };
  const copy = async (v: PersonView) => {
    await navigator.clipboard.writeText(chargeText(v, money, fmtDate, name));
    toast('Cobrança copiada. Cole no WhatsApp ou onde preferir.');
  };
  const remove = async (v: PersonView) => {
    const n = v.items.length + v.payments.length;
    if (await confirm({ title: `Excluir ${v.person.name}?`, danger: true, confirmLabel: 'Excluir pessoa',
      message: `${n ? `As ${n} marcações dela saem das transações (as transações continuam, mas voltam a contar inteiras como suas).\n` : ''}Isso não pode ser desfeito.` }))
      await action('DELETE', `/people/${v.person.id}`, undefined, 'Pessoa excluída');
  };

  return (
    <div className="space-y-4">
      <PageHeader title="A receber" subtitle="Quem te deve e quanto. A parte dos outros não conta como sua despesa, e o pagamento de volta não conta como receita."
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Nova pessoa</Button>} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5"><p className="text-xs text-muted">Te devem</p><Money value={total} tone="income" className="mt-1 block text-xl font-semibold" />
          {upcomingTotal > 0 && <p className="mt-0.5 text-xs text-muted">+ {money(upcomingTotal)} a vencer em faturas futuras</p>}</Card>
        <Card className="p-5"><p className="text-xs text-muted">Pessoas com saldo</p><p className="mt-1 text-xl font-semibold">{views.filter((v) => v.balance > 0).length}</p></Card>
        <Card className="p-5"><p className="text-xs text-muted">Pagamentos para conferir</p><p className="mt-1 text-xl font-semibold">{suggestions.length}</p></Card>
      </div>

      {suggestions.length > 0 && (
        <Card>
          <CardHeader title="Pagamentos para conferir" subtitle="Pix recebidos com o nome de quem te deve. Confirme para abater." icon={HandCoins} />
          <ul className="divide-y divide-line pb-2">
            {suggestions.map((s) => (
              <li key={`${s.tx.id}:${s.person.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{name(s.tx)}</p>
                  <p className="text-xs text-muted">{fmtDate(s.tx.date)} · recebido {money(s.tx.amount)}</p>
                </div>
                <Button size="sm" variant="primary" icon={Check} onClick={() => accept(s)}>Abater {money(s.amount)} de {s.person.name}</Button>
                <IconButton icon={X} label="Não é pagamento dela" onClick={() => ignore(s)} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {views.length === 0 ? (
        <Card><EmptyState icon={Users} title="Ninguém te deve (ainda)"
          text="Ao editar uma compra, use “Parte é de outra pessoa” para marcar quanto é dela. Ou cadastre a pessoa aqui primeiro."
          action={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Nova pessoa</Button>} /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {[...views].sort((a, b) => b.balance - a.balance).map((v) => (
            <Card key={v.person.id}>
              <div className="flex items-start gap-3 px-5 pt-5 pb-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{v.person.name}</p>
                  <p className="text-xs text-muted">{v.balance > 0 ? `Te deve desde ${fmtDate(v.oldestOpen!)}` : v.balance < 0 ? 'Pagou a mais (crédito dela)' : 'Em dia'}</p>
                  {v.upcoming > 0 && <p className="text-xs text-muted">+ {money(v.upcoming)} em faturas dos próximos meses</p>}
                </div>
                <Money value={v.balance} tone={v.balance > 0 ? 'income' : undefined} className="text-lg font-semibold" />
              </div>
              <div className="flex gap-1 px-4 pb-2">
                {v.balance > 0 && <Button size="sm" icon={Copy} onClick={() => copy(v)}>Copiar cobrança</Button>}
                <IconButton icon={Pencil} label="Editar pessoa" onClick={() => setEditing(v.person)} />
                <IconButton icon={Trash2} label="Excluir pessoa" className="hover:text-danger" onClick={() => remove(v)} />
              </div>
              <ul className="divide-y divide-line border-t border-line pb-2 text-sm">
                {v.items.filter((i) => i.open > 0).map((i) => (
                  <li key={`o${i.tx.id}-${i.parcel?.number ?? 0}`}><button type="button" onClick={() => openTx(i.tx)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-surface-2">
                    <span className="min-w-0 flex-1"><span className="block truncate">{name(i.tx)}</span>
                      <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted">{fmtDate(i.tx.date)}{i.parcel && ` · parcela ${i.parcel.number}/${i.parcel.total}`} · <Source t={i.tx} /></span></span>
                    {i.open < i.amount && <span className="text-xs text-muted">de {money(i.amount)}</span>}
                    <Money value={i.open} className="font-medium" />
                  </button></li>
                ))}
                {v.upcomingItems.filter((i) => i.open > 0).slice(0, UPCOMING_MAX).map((i) => (
                  <li key={`u${i.tx.id}-${i.parcel?.number ?? 0}`}><button type="button" onClick={() => openTx(i.tx)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-surface-2">
                    <span className="min-w-0 flex-1"><span className="block truncate">{name(i.tx)}</span>
                      <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted">{fmtDate(i.tx.date)}{i.parcel && ` · parcela ${i.parcel.number}/${i.parcel.total}`} · fatura de {monthLabel(i.due)} · <Source t={i.tx} /></span></span>
                    <Badge tone="muted">a vencer</Badge>
                    <Money value={i.open} className="font-medium text-muted" />
                  </button></li>
                ))}
                {v.upcomingItems.filter((i) => i.open > 0).length > UPCOMING_MAX && <li className="px-5 py-2 text-xs text-muted">+ {v.upcomingItems.filter((i) => i.open > 0).length - UPCOMING_MAX} parcela(s) em faturas mais adiante</li>}
                {v.payments.slice(0, 5).map((p) => (
                  <li key={`p${p.tx.id}`}><button type="button" onClick={() => openTx(p.tx)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-surface-2">
                    <span className="min-w-0 flex-1"><span className="block truncate">{name(p.tx)}</span><span className="flex flex-wrap items-center gap-x-1 text-xs text-muted">{fmtDate(p.tx.date)} · <Source t={p.tx} /></span></span>
                    <Badge tone="accent">pagou</Badge>
                    <Money value={p.amount} tone="income" signed className="font-medium" />
                  </button></li>
                ))}
                {v.items.length === 0 && v.upcomingItems.length === 0 && v.payments.length === 0 && <li className="px-5 py-3 text-xs text-muted">Nada marcado ainda.</li>}
              </ul>
            </Card>
          ))}
        </div>
      )}
      <PersonModal person={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function Source({ t }: { t: Tx }) {
  const { ledger } = useLedger();
  const card = t.card_id ? ledger?.cardById.get(t.card_id) : null;
  const acc = !card && t.account_id ? ledger?.accById.get(t.account_id) : null;
  if (!card && !acc) return null;
  const Icon = card ? CreditCard : Landmark;
  return <span className="inline-flex min-w-0 items-center gap-1"><Icon className="size-3 shrink-0" /><span className="truncate">{card ? card.name : acc!.name}</span></span>;
}

function PersonModal({ person, onClose }: { person: Partial<Person> | null; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({ name: person?.name ?? '', aliases: person?.aliases ?? '' }), person);
  const save = () => submit(async () => {
    if (person?.id) await action('PUT', `/people/${person.id}`, form, 'Pessoa atualizada');
    else await action('POST', '/people', form, 'Pessoa adicionada');
    onClose();
  });
  return (
    <Modal open={!!person} onClose={onClose} size="sm" title={person?.id ? 'Editar pessoa' : 'Nova pessoa'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <Field label="Nome" hint="Use o nome como aparece no Pix dela, para o app reconhecer os pagamentos.">
          <Input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} placeholder="Ex.: Ana Souza" />
        </Field>
        <Field label="Outros nomes (um por linha)" hint="Se ela às vezes paga por outra conta, por exemplo o Pix do marido.">
          <Textarea value={form.aliases} onChange={(e) => set('aliases', e.target.value)} rows={3} maxLength={2000} />
        </Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
