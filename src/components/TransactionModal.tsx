import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CreditCard, Landmark, StickyNote, Wand2 } from 'lucide-react';
import { Button, Field, FormError, Input, Modal, MoneyInput, Segmented, Select, Textarea, cn, useForm } from './ui.tsx';
import { autoName, nameKey } from '../../shared/merchant.ts';
import { api, useAction } from '../lib/api.ts';
import { PeopleSplit, checkPeopleRows, peopleInit } from './PeopleSplit.tsx';
import { useLedger } from '../lib/ledger.ts';
import { centsToInput, money, monthName, monthLabel } from '../lib/format.ts';
import { buildInstallments, parseMoney, todayISO, type Tx, type TxType } from '../../shared/finance.ts';

type Initial = Partial<Tx> & { type?: TxType };
const Ctx = createContext<(initial?: Initial) => void>(() => {});
export const useTxModal = () => useContext(Ctx);

export function TxModalProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; initial: Initial; n: number }>({ open: false, initial: {}, n: 0 });
  return (
    <Ctx.Provider value={(initial = {}) => setState((s) => ({ open: true, initial, n: s.n + 1 }))}>
      {children}
      <TransactionModal open={state.open} initial={state.initial} resetKey={state.n} onClose={() => setState((s) => ({ ...s, open: false }))} />
    </Ctx.Provider>
  );
}

const QUICK_INSTALLMENTS = [1, 2, 3, 4, 5, 6, 10, 12];

function TransactionModal({ open, onClose, initial, resetKey }: { open: boolean; onClose: () => void; initial: Initial; resetKey: number }) {
  const { data, ledger } = useLedger();
  const action = useAction();
  const primaryCard = data?.cards.find((c) => c.is_primary) ?? data?.cards[0];
  const { form, set, error, saving, submit } = useForm(() => ({
    type: (initial.type ?? 'expense') as TxType,
    description: initial.description ?? '',
    amount: initial.amount ? centsToInput(initial.amount) : '',
    date: initial.date ?? todayISO(),
    category_id: initial.category_id ?? null as number | null,
    method: (initial.card_id ? 'card' : 'account') as 'account' | 'card',
    account_id: initial.account_id ?? data?.accounts[0]?.id ?? null as number | null,
    to_account_id: initial.to_account_id ?? data?.accounts[1]?.id ?? null as number | null,
    card_id: initial.card_id ?? primaryCard?.id ?? null as number | null,
    installments: initial.installments ?? 1,
    custom: !!initial.installments && !QUICK_INSTALLMENTS.includes(initial.installments),
    notes: initial.notes ?? '',
    showNotes: !!initial.notes,
    display_name: initial.display_name ?? '',
    ...peopleInit(initial.id ? (data?.person_links ?? []).filter((l) => l.transaction_id === initial.id) : []),
  }), resetKey);
  const [ask, setAsk] = useState(false);

  const sameName = useMemo(() => {
    if (!initial.id || !initial.description) return { real: 0, shown: 0 };
    const others = (data?.transactions ?? []).filter((t) => t.id !== initial.id);
    const real = nameKey(initial.description), shown = nameKey(initial.display_name || initial.description);
    return {
      real: others.filter((t) => nameKey(t.description) === real).length,
      shown: others.filter((t) => nameKey(t.display_name || t.description) === shown).length,
    };
  }, [data, initial]);

  const editing = !!initial.id;
  const special = form.type === 'invoice_payment' || form.type === 'refund';
  const cents = parseMoney(form.amount);
  const kind = form.type === 'income' ? 'income' : 'expense';
  const categories = data?.categories.filter((c) => c.kind === kind) ?? [];
  const card = data?.cards.find((c) => c.id === form.card_id);
  const cardView = ledger?.cards.find((c) => c.card.id === form.card_id);
  const isCard = form.type === 'expense' && form.method === 'card';

  const preview = useMemo(() => {
    if (!isCard || !card || !cents || form.installments < 1) return null;
    const parts = buildInstallments(cents, form.date, form.installments, card);
    return { parts, first: parts[0].invoice_key, last: parts[parts.length - 1].invoice_key };
  }, [isCard, card, cents, form.installments, form.date]);

  const categoryId = form.type === 'transfer' || form.type === 'invoice_payment' ? null : form.category_id;
  const changedNameOrCategory = form.display_name.trim().replace(/\s+/g, ' ') !== (initial.display_name ?? '') || categoryId !== (initial.category_id ?? null);
  type ApplyTo = 'description' | 'display_name';
  const save = (apply?: ApplyTo | null) => submit(async () => {
    if (!cents || cents <= 0) throw new Error('Informe um valor válido, por exemplo 1.200,50');
    if (editing && apply === undefined && changedNameOrCategory && (sameName.real || sameName.shown)) { setAsk(true); return; }
    setAsk(false);
    const body = {
      type: form.type, description: form.description, amount: cents, date: form.date, notes: form.notes,
      category_id: categoryId,
      account_id: isCard ? null : form.account_id,
      to_account_id: form.type === 'transfer' ? form.to_account_id : null,
      card_id: isCard ? form.card_id : form.type === 'invoice_payment' ? initial.card_id : null,
      installments: isCard ? form.installments : 1,
      invoice_key: initial.invoice_key ?? null,
      refund_of: initial.refund_of ?? null,
      display_name: form.display_name,
      apply_to: editing ? apply ?? null : null,
    };
    const others = apply === 'description' ? sameName.real : apply === 'display_name' ? sameName.shown : 0;
    const msg = editing ? (others ? `Transação atualizada; aplicado em mais ${others}` : 'Transação atualizada')
      : form.type === 'invoice_payment' ? 'Pagamento registrado' : 'Transação adicionada';
    const canPeople = form.type === 'expense' || form.type === 'income';
    const hadPeople = editing && (data?.person_links ?? []).some((l) => l.transaction_id === initial.id);
    if (!canPeople || (!form.split && !hadPeople)) {
      if (editing) await action('PUT', `/transactions/${initial.id}`, body, msg);
      else await action('POST', '/transactions', body, msg);
      onClose();
      return;
    }
    const rows = form.split ? checkPeopleRows(form.people, cents) : [];
    const { id } = await api<{ id: number }>(editing ? 'PUT' : 'POST', editing ? `/transactions/${initial.id}` : '/transactions', body);
    const items = [];
    for (const r of rows) items.push({ person_id: r.person_id ?? (await api<{ id: number }>('POST', '/people', { name: r.name })).id, amount: r.amount });
    await action('PUT', `/transactions/${id}/people`, { items }, msg);
    onClose();
  });

  const title = editing ? 'Editar transação'
    : form.type === 'invoice_payment' ? 'Pagar fatura'
    : form.type === 'refund' ? 'Registrar estorno'
    : initial.description ? 'Duplicar transação' : 'Nova transação';

  return (
    <>
    <Modal open={open} onClose={ask ? () => setAsk(false) : onClose} title={title}
      subtitle={form.type === 'invoice_payment' ? 'Sai da conta escolhida e libera limite. Não conta como nova despesa.' : form.type === 'refund' ? 'Abate a compra original nos relatórios e devolve o valor.' : undefined}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" loading={saving && !ask} onClick={() => save()}>{editing ? 'Salvar' : form.type === 'invoice_payment' ? 'Confirmar pagamento' : 'Adicionar'}</Button>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        {!special && !editing && (
          <Segmented value={form.type} onChange={(v) => { set('type', v); set('category_id', null); }} options={[
            { value: 'expense', label: 'Despesa', icon: ArrowUpRight },
            { value: 'income', label: 'Receita', icon: ArrowDownLeft },
            { value: 'transfer', label: 'Transferência', icon: ArrowLeftRight },
          ]} />
        )}

        <MoneyInput large value={form.amount} onChange={(v) => set('amount', v)} aria-label="Valor" />

        <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
          {editing ? (
            <Field label="Nome real"><Input value={form.description} disabled readOnly title={form.description} /></Field>
          ) : (
            <Field label="Descrição">
              <Input value={form.description} onChange={(e) => set('description', e.target.value)}
                placeholder={form.type === 'income' ? 'Ex.: Salário' : form.type === 'transfer' ? 'Ex.: Reserva' : 'Ex.: Mercado'} maxLength={200} />
            </Field>
          )}
          <Field label="Data"><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} required /></Field>
        </div>
        {editing && (
          <div className="space-y-2">
            <Field label="Nome de exibição" hint="Em branco, aparece o nome real.">
              <Input value={form.display_name} onChange={(e) => set('display_name', e.target.value)} placeholder={form.description} maxLength={120} />
            </Field>
            <Button type="button" size="sm" icon={Wand2} onClick={() => set('display_name', autoName(form.description))}>Renomear automaticamente</Button>
          </div>
        )}

        {form.type === 'expense' && (
          <div>
            <span className="mb-1.5 block text-xs font-medium text-muted">Forma de pagamento</span>
            <Segmented value={form.method} onChange={(v) => set('method', v)} options={[
              { value: 'account', label: 'Conta corrente', icon: Landmark },
              { value: 'card', label: 'Cartão de crédito', icon: CreditCard },
            ]} />
          </div>
        )}

        {form.type === 'transfer' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <AccountSelect label="De" value={form.account_id} onChange={(v) => set('account_id', v)} />
            <AccountSelect label="Para" value={form.to_account_id} onChange={(v) => set('to_account_id', v)} />
          </div>
        ) : isCard ? (
          <div className="space-y-3">
            <Field label="Cartão" hint={cardView && `Disponível: ${money(cardView.available)}`}>
              <Select value={form.card_id ?? ''} onChange={(e) => set('card_id', Number(e.target.value) || null)}>
                {!data?.cards.length && <option value="">Cadastre um cartão primeiro</option>}
                {data?.cards.map((c) => <option key={c.id} value={c.id}>{c.issuer} {c.name}{c.last4 ? ` ···· ${c.last4}` : ''}</option>)}
              </Select>
            </Field>
            <div>
                <span className="mb-1.5 block text-xs font-medium text-muted">Parcelamento</span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_INSTALLMENTS.map((n) => (
                    <button key={n} type="button" onClick={() => { set('installments', n); set('custom', false); }}
                      className={cn('h-8 min-w-11 rounded-lg border px-2.5 text-xs font-medium transition',
                        !form.custom && form.installments === n ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}>
                      {n === 1 ? 'À vista' : `${n}x`}
                    </button>
                  ))}
                  <button type="button" onClick={() => set('custom', true)}
                    className={cn('h-8 rounded-lg border px-2.5 text-xs font-medium transition', form.custom ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg')}>
                    Outro
                  </button>
                  {form.custom && <Input type="number" min={1} max={72} value={form.installments} onChange={(e) => set('installments', Math.max(1, Math.min(72, Number(e.target.value) || 1)))} className="h-8 w-20" aria-label="Número de parcelas" />}
                </div>
              </div>
            {preview && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface-2/60 p-3 text-xs sm:grid-cols-4">
                <Info label="Valor total" value={money(cents!)} />
                <Info label={form.installments > 1 ? `${form.installments} parcelas de` : 'Parcela única'} value={money(preview.parts[preview.parts.length - 1].amount)} />
                <Info label="Primeira fatura" value={monthName(preview.first)} />
                <Info label={form.installments > 1 ? 'Última parcela' : 'Vencimento'} value={monthLabel(preview.last)} />
              </div>
            )}
          </div>
        ) : form.type !== 'refund' && (
          <AccountSelect label={form.type === 'income' ? 'Recebido em' : form.type === 'invoice_payment' ? 'Pago com a conta' : 'Conta'} value={form.account_id} onChange={(v) => set('account_id', v)} />
        )}

        {form.type !== 'transfer' && !special && (
          <Field label="Categoria">
            <Select value={form.category_id ?? ''} onChange={(e) => set('category_id', Number(e.target.value) || null)}>
              <option value="">Sem categoria</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}

        {(form.type === 'expense' || form.type === 'income') && (
          <PeopleSplit kind={form.type} total={cents ?? 0} people={data?.people ?? []}
            split={form.split} onSplit={(v) => set('split', v)} rows={form.people} onRows={(v) => set('people', v)} />
        )}

        {form.showNotes ? (
          <Field label="Observações"><Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} /></Field>
        ) : (
          <button type="button" onClick={() => set('showNotes', true)} className="flex items-center gap-1.5 text-xs text-muted hover:text-fg">
            <StickyNote className="size-3.5" /> Adicionar observação
          </button>
        )}
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
    <Modal open={open && ask} onClose={() => setAsk(false)} size="sm" title="Fazer o mesmo em outras transações?"
      subtitle="Aplica o nome de exibição e a categoria abaixo. A categoria só muda nas do mesmo tipo (despesa ou receita)."
      footer={<Button variant="ghost" onClick={() => setAsk(false)}>Voltar</Button>}>
      <div className="mb-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-2xl bg-surface-2 p-3 text-sm">
        <span className="text-muted">Nome</span><span className="truncate font-medium">{form.display_name.trim() || <span className="text-muted">nome real de cada uma</span>}</span>
        <span className="text-muted">Categoria</span><span className="truncate font-medium">{data?.categories.find((c) => c.id === categoryId)?.name ?? 'Sem categoria'}</span>
      </div>
      <div className="space-y-2">
        <ApplyOption disabled={!sameName.real} onClick={() => save('description')}
          title="Todas com o mesmo nome real" detail={`“${initial.description}” · ${plural(sameName.real)}`} />
        <ApplyOption disabled={!sameName.shown} onClick={() => save('display_name')}
          title="Todas exibidas com o mesmo nome" detail={`“${initial.display_name || initial.description}” · ${plural(sameName.shown)}`} />
        <ApplyOption onClick={() => save(null)} title="Só nesta transação" />
      </div>
    </Modal>
    </>
  );
}

const plural = (n: number) => `${n} outra${n === 1 ? '' : 's'}`;
const ApplyOption = ({ title, detail, disabled, onClick }: { title: string; detail?: string; disabled?: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} onClick={onClick}
    className="w-full rounded-2xl border border-line px-4 py-3 text-left transition hover:border-accent hover:bg-accent-soft disabled:pointer-events-none disabled:opacity-40">
    <div className="text-sm font-medium">{title}</div>
    {detail && <div className="mt-0.5 truncate text-xs text-muted">{detail}</div>}
  </button>
);

const Info = ({ label, value }: { label: string; value: string }) => (
  <div><div className="text-muted">{label}</div><div className="num mt-0.5 text-sm font-semibold">{value}</div></div>
);

export function AccountSelect({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  const { data, ledger } = useLedger();
  return (
    <Field label={label}>
      <Select value={value ?? ''} onChange={(e) => onChange(Number(e.target.value) || null)}>
        {!data?.accounts.length && <option value="">Cadastre uma conta primeiro</option>}
        {data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.institution ? `${a.institution} · ` : ''}{a.name} — {money(ledger?.balances.get(a.id) ?? 0)}</option>)}
      </Select>
    </Field>
  );
}
