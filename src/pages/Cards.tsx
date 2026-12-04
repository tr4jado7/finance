import { useState } from 'react';
import { Link } from 'react-router';
import { CreditCard, Pencil, Plus, ReceiptText, Star, Trash2, Layers } from 'lucide-react';
import { useLedger, type CardView } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, CardHeader, ColorPicker, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, Money, MoneyInput, PageHeader, PageSkeleton, Progress, Select, Toggle, confirm, toast, useForm, cn } from '../components/ui.tsx';
import { StackedBars } from '../components/charts.tsx';
import { centsToInput, money, monthLabel, pct } from '../lib/format.ts';
import { parseMoney, type Card as CardT } from '../../shared/finance.ts';

const BRANDS = ['Mastercard', 'Visa', 'Elo', 'American Express', 'Hipercard', 'Outra'];

export function CardVisual({ c, compact }: { c: CardView; compact?: boolean }) {
  const { card } = c;
  return (
    <div className={cn('relative overflow-hidden rounded-2xl p-5 text-white shadow-soft', compact ? 'aspect-[1.9]' : 'aspect-[1.7]')}
      style={{ background: `linear-gradient(135deg, ${card.color} 0%, ${card.color}cc 45%, #0a0a0a 140%)` }}>
      <div className="pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex h-full flex-col">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-white/70">{card.issuer}</p>
            <p className="text-base font-semibold">{card.name}</p>
          </div>
          {card.is_primary ? <Star className="size-4 fill-white/90 text-white/90" aria-label="Cartão principal" /> : null}
        </div>
        <div className="mt-auto">
          <p className="text-[11px] text-white/60">{c.toPay.length ? 'Fatura fechada · a pagar' : 'Fatura atual'}</p>
          <p className="money num text-2xl font-semibold tracking-tight">{money(c.toPay.length ? c.toPay.reduce((s, i) => s + i.remaining, 0) : c.current.total)}</p>
          <div className="mt-2 flex items-end justify-between text-xs text-white/70">
            <span className="num tracking-widest">{card.last4 ? `•••• ${card.last4}` : ''}</span>
            <span className="font-semibold italic text-white/90">{card.brand}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Cards() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const [editing, setEditing] = useState<Partial<CardT> | null>(null);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;

  const remove = async (c: CardT) => {
    const txs = data.transactions.filter((t) => t.card_id === c.id);
    const payments = txs.filter((t) => t.type === 'invoice_payment').length;
    const recurring = data.recurring.filter((r) => r.card_id === c.id).length;
    const lines = [
      `O cartão "${c.name}" será excluído definitivamente.`,
      txs.length ? `• ${txs.length - payments} compra(s)/estorno(s), com todas as parcelas, também serão apagados.` : '• Ele não tem compras nem pagamentos.',
      payments ? `• ${payments} pagamento(s) de fatura também serão apagados: o valor volta ao saldo das contas que pagaram.` : '',
      recurring ? `• ${recurring} recorrência(s) deste cartão também serão excluídas.` : '',
      '• As faturas importadas deste cartão também saem.',
      'Uma cópia do banco de dados é salva em data/backups antes de excluir.',
    ];
    if (await confirm({ title: 'Excluir cartão e transações?', message: lines.filter(Boolean).join('\n'), confirmLabel: txs.length ? `Excluir cartão e ${txs.length} transação(ões)` : 'Excluir cartão', danger: true }))
      await action('DELETE', `/cards/${c.id}`, undefined, 'Cartão excluído').catch((e) => toast(e.message, 'error'));
  };
  const makePrimary = (c: CardT) => action('PUT', `/cards/${c.id}`, { ...c, is_primary: 1 }, `${c.name} agora é o cartão principal`);

  const instByTx = new Map<number, { paid: number; left: number; leftAmount: number; next?: string }>();
  const refundOf = new Map(data.transactions.filter((t) => t.refund_of).map((t) => [t.id, t.refund_of!]));
  const cancelled = new Map<string, number>();
  for (const i of data.installments) {
    const p = i.amount < 0 && i.number > 0 ? refundOf.get(i.transaction_id) : undefined;
    if (p) cancelled.set(`${p}:${i.number}`, (cancelled.get(`${p}:${i.number}`) ?? 0) - i.amount);
  }
  for (const c of ledger.cards) {
    const paidInvoices = new Set(c.invoices.filter((inv) => inv.status === 'paid').map((inv) => inv.key));
    for (const i of data.installments.filter((i) => i.card_id === c.card.id && i.total > 1 && i.amount > 0)) {
      const amount = i.amount - (cancelled.get(`${i.transaction_id}:${i.number}`) ?? 0);
      if (amount <= 0) continue;
      const e = instByTx.get(i.transaction_id) ?? { paid: 0, left: 0, leftAmount: 0 };
      if (paidInvoices.has(i.invoice_key)) e.paid++; else { e.left++; e.leftAmount += amount; if (!e.next || i.invoice_key < e.next) e.next = i.invoice_key; }
      instByTx.set(i.transaction_id, e);
    }
  }
  const active = data.transactions.filter((t) => instByTx.get(t.id)?.left).map((t) => ({ t, ...instByTx.get(t.id)! }));

  const months = new Map<string, Record<string, number | string>>();
  for (const c of ledger.cards)
    for (const inv of c.invoices.filter((i) => (i.status === 'future' || i.status === 'open') && i.total > 0)) {
      const row = months.get(inv.key) ?? { key: inv.key };
      row[`c${c.card.id}`] = inv.total;
      months.set(inv.key, row);
    }
  const future = [...months.values()].sort((a, b) => String(a.key).localeCompare(String(b.key))).slice(0, 12);

  return (
    <div className="space-y-6">
      <PageHeader title="Cartões" subtitle={<>Limite disponível <Money value={ledger.availableCredit} tone="income" className="font-medium" /> de <Money value={ledger.totalLimit} /></>}
        actions={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Novo cartão</Button>} />

      {ledger.cards.length === 0 ? (
        <Card><EmptyState icon={CreditCard} title="Nenhum cartão cadastrado" text="Cadastre seus cartões para controlar faturas, parcelas e limites." action={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Adicionar cartão</Button>} /></Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {ledger.cards.map((c) => (
            <div key={c.card.id} className="space-y-3">
              <Link to={`/faturas?cartao=${c.card.id}`} className="block transition hover:-translate-y-0.5"><CardVisual c={c} /></Link>
              <Card className="p-4">
                <div className="flex justify-between text-xs text-muted"><span>Limite utilizado</span><span>{pct(c.pct)}</span></div>
                <Progress value={c.pct} className="mt-2" />
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div><p className="text-xs text-muted">Disponível</p><Money value={c.available} tone={c.available < 0 ? 'expense' : 'income'} className="font-semibold" /></div>
                  <div><p className="text-xs text-muted">Limite total</p><Money value={c.card.credit_limit} className="font-semibold" /></div>
                  <div><p className="text-xs text-muted">Fecha / vence</p><p className="num">dia {c.card.closing_day} / dia {c.card.due_day}</p></div>
                  <div><p className="text-xs text-muted">Pago com</p><p className="truncate">{c.card.pay_account_id ? ledger.accById.get(c.card.pay_account_id)?.name ?? '—' : '—'}</p></div>
                </div>
                {c.toPay.length > 0 && <p className="mt-3 text-xs"><Badge tone={c.toPay.some((i) => i.status === 'overdue') ? 'danger' : 'warn'}>{c.toPay.length} fatura(s) a pagar</Badge></p>}
                <div className="mt-3 flex items-center gap-1 border-t border-line pt-3">
                  <Link to={`/faturas?cartao=${c.card.id}`}><Button size="sm" variant="ghost" icon={ReceiptText}>Faturas</Button></Link>
                  {!c.card.is_primary && <Button size="sm" variant="ghost" icon={Star} onClick={() => makePrimary(c.card)}>Tornar principal</Button>}
                  <div className="ml-auto flex">
                    <IconButton icon={Pencil} label="Editar" onClick={() => setEditing(c.card)} />
                    <IconButton icon={Trash2} label="Excluir" className="hover:text-danger" onClick={() => remove(c.card)} />
                  </div>
                </div>
              </Card>
            </div>
          ))}
        </div>
      )}

      {future.length > 0 && (
        <Card>
          <CardHeader title="Próximas faturas" subtitle="Valores já comprometidos com compras e parcelas lançadas" />
          <div className="px-3 pb-4">
            <StackedBars data={future} bars={ledger.cards.map((c) => ({ key: `c${c.card.id}`, name: c.card.name, color: c.card.color }))} height={220} />
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Compras parceladas em andamento" icon={Layers} />
        {active.length === 0 ? <EmptyState icon={Layers} title="Nenhuma compra parcelada em aberto" /> : (
          <div className="divide-y divide-line pb-2">
            {active.map(({ t, paid, left, leftAmount, next }) => (
              <div key={t.id} className="flex items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={t.description}>{ledger.nameOf(t)}</p>
                  <p className="text-xs text-muted">{ledger.cardById.get(t.card_id!)?.name} · {t.installments}x de <Money value={Math.floor(t.amount / t.installments)} /> · próxima em {next && monthLabel(next)}</p>
                  <Progress value={paid / t.installments} className="mt-2 max-w-xs" color="var(--accent)" />
                </div>
                <div className="text-right text-sm">
                  <p className="text-xs text-muted">{paid}/{t.installments} pagas</p>
                  <p>Restam <Money value={leftAmount} className="font-semibold" /></p>
                  <p className="text-xs text-muted">{left} parcela(s)</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <CardModal card={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function CardModal({ card, onClose }: { card: Partial<CardT> | null; onClose: () => void }) {
  const { data } = useLedger();
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({
    name: card?.name ?? '', issuer: card?.issuer ?? '', brand: card?.brand || 'Mastercard', last4: card?.last4 ?? '',
    limit: card?.credit_limit != null ? centsToInput(card.credit_limit) : '', closing: card?.closing_day ?? 1, due: card?.due_day ?? 10,
    pay: card?.pay_account_id ?? data?.accounts[0]?.id ?? null, color: card?.color ?? '#7c3aed', primary: !!card?.is_primary || !data?.cards.length,
  }), card);
  const save = () => submit(async () => {
    const limit = parseMoney(form.limit);
    if (limit === null) throw new Error('Informe o limite do cartão');
    const body = { name: form.name, issuer: form.issuer, brand: form.brand, last4: form.last4 || null, credit_limit: limit, closing_day: Number(form.closing), due_day: Number(form.due), pay_account_id: form.pay, color: form.color, is_primary: form.primary };
    if (card?.id) await action('PUT', `/cards/${card.id}`, body, 'Cartão atualizado');
    else await action('POST', '/cards', body, 'Cartão criado');
    onClose();
  });
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <Modal open={!!card} onClose={onClose} title={card?.id ? 'Editar cartão' : 'Novo cartão'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Banco emissor"><Input value={form.issuer} onChange={(e) => set('issuer', e.target.value)} placeholder="Ex.: Nubank" /></Field>
          <Field label="Nome do cartão"><Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Roxinho" /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Bandeira"><Select value={form.brand} onChange={(e) => set('brand', e.target.value)}>{BRANDS.map((b) => <option key={b}>{b}</option>)}</Select></Field>
          <Field label="Final (opcional)"><Input value={form.last4} onChange={(e) => set('last4', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" inputMode="numeric" /></Field>
          <Field label="Limite total"><MoneyInput value={form.limit} onChange={(v) => set('limit', v)} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dia de fechamento" hint="Compras a partir deste dia vão para a próxima fatura.">
            <Select value={form.closing} onChange={(e) => set('closing', Number(e.target.value))}>{days.map((d) => <option key={d} value={d}>{d}</option>)}</Select>
          </Field>
          <Field label="Dia de vencimento"><Select value={form.due} onChange={(e) => set('due', Number(e.target.value))}>{days.map((d) => <option key={d} value={d}>{d}</option>)}</Select></Field>
          <Field label="Pagar com a conta">
            <Select value={form.pay ?? ''} onChange={(e) => set('pay', Number(e.target.value) || null)}>
              <option value="">—</option>
              {data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.institution}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Cor"><ColorPicker value={form.color} onChange={(v) => set('color', v)} /></Field>
        <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2.5">
          <span className="text-sm">Cartão principal <span className="block text-xs text-muted">Sugerido primeiro ao lançar compras</span></span>
          <Toggle checked={form.primary} onChange={(v) => set('primary', v)} label="Cartão principal" />
        </div>
        {card?.id && <p className="text-xs text-muted">Mudar fechamento/vencimento afeta apenas compras novas ou editadas; parcelas já lançadas continuam nas faturas originais.</p>}
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
