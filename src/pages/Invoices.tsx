import { useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router';
import type { Invoice } from '../../shared/finance.ts';
import { CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Plus, ReceiptText, Trash2, Undo2, Wallet } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, IconButton, Money, PageHeader, PageSkeleton, confirm, toast, cn } from '../components/ui.tsx';
import { useTxModal } from '../components/TransactionModal.tsx';
import { CategoryIcon } from '../components/icons.tsx';
import { INVOICE_STATUS, fmtDate, monthLabel } from '../lib/format.ts';

const STATUS_DOT: Record<Invoice['status'], string> = {
  paid: 'bg-accent', open: 'bg-sky-500', future: 'bg-line', closed: 'bg-warn', overdue: 'bg-danger',
};

function InvoiceStrip({ invoices, selected, currentKey, onSelect }: { invoices: Invoice[]; selected: string; currentKey: string; onSelect: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = invoices.findIndex((i) => i.key === selected);
  const first = useRef(true);
  const reveal = (key: string, center: boolean, behavior: ScrollBehavior) => {
    const c = ref.current, el = c?.querySelector<HTMLElement>(`[data-key="${key}"]`);
    if (!c || !el) return;
    const pad = 12, left = el.offsetLeft, right = left + el.offsetWidth;
    let target: number | null = null;
    if (center) target = left - (c.clientWidth - el.offsetWidth) / 2;
    else if (left < c.scrollLeft + pad) target = left - pad;
    else if (right > c.scrollLeft + c.clientWidth - pad) target = right - c.clientWidth + pad;
    if (target !== null) c.scrollTo({ left: Math.max(0, target), behavior });
  };
  useEffect(() => {
    reveal(selected, first.current, first.current ? 'auto' : 'smooth');
    first.current = false;
  }, [selected]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || c.scrollWidth <= c.clientWidth) return;
      e.preventDefault();
      c.scrollLeft += e.deltaY;
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, []);
  const select = (key: string) => { onSelect(key); reveal(key, false, 'smooth'); };
  const step = (d: number) => { const next = invoices[idx + d]; if (next) select(next.key); };
  return (
    <div className="flex items-center gap-1.5 border-b border-line px-2 py-2.5">
      <IconButton icon={ChevronLeft} label="Fatura anterior" disabled={idx <= 0} onClick={() => step(-1)} className="disabled:opacity-30" />
      <div ref={ref} role="tablist" aria-label="Faturas" tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } }}
        className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-xl pt-0.5 pb-2 [scrollbar-color:var(--muted)_transparent] focus-visible:outline-2 focus-visible:outline-accent">
        {invoices.map((i) => (
          <button key={i.key} data-key={i.key} role="tab" aria-selected={i.key === selected} tabIndex={-1} onClick={() => select(i.key)}
            title={INVOICE_STATUS[i.status].label + (i.markedPaid ? ' (marcada por você)' : '')}
            className={cn('min-w-24 shrink-0 rounded-xl border px-3 py-1.5 text-left transition',
              i.key === selected ? 'border-accent/50 bg-accent-soft' : 'border-transparent hover:bg-surface-2')}>
            <span className={cn('flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', i.key === selected ? 'text-fg' : 'text-muted')}>
              <span className={cn('size-1.5 shrink-0 rounded-full', STATUS_DOT[i.status])} />
              {monthLabel(i.key)}
              {i.key === currentKey && <span className="text-[10px] font-normal text-sky-500">atual</span>}
            </span>
            <Money value={i.total} className={cn('block text-xs', i.key === selected ? 'font-semibold' : 'text-muted')} />
          </button>
        ))}
      </div>
      <IconButton icon={ChevronRight} label="Próxima fatura" disabled={idx >= invoices.length - 1} onClick={() => step(1)} className="disabled:opacity-30" />
      <Button size="sm" variant="ghost" onClick={() => select(currentKey)} disabled={selected === currentKey} className="max-sm:hidden">Atual</Button>
    </div>
  );
}

export default function Invoices() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const [params, setParams] = useSearchParams();
  const openTx = useTxModal();
  const action = useAction();
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;
  if (!ledger.cards.length) return (
    <div><PageHeader title="Faturas" />
      <Card><EmptyState icon={CreditCard} title="Nenhum cartão cadastrado" text="As faturas aparecem aqui assim que você cadastrar um cartão." action={<Link to="/cartoes"><Button variant="primary" icon={Plus}>Adicionar cartão</Button></Link>} /></Card>
    </div>
  );

  const cv = ledger.cards.find((c) => String(c.card.id) === params.get('cartao')) ?? ledger.cards[0];
  const inv = cv.invoices.find((i) => i.key === params.get('mes')) ?? cv.toPay[0] ?? cv.current;
  const go = (cardId: number, key?: string) => setParams(key ? { cartao: String(cardId), mes: key } : { cartao: String(cardId) }, { replace: true });
  const st = INVOICE_STATUS[inv.status];
  const txById = new Map(data.transactions.map((t) => [t.id, t]));
  const items = inv.items.map((i) => ({ i, t: txById.get(i.transaction_id)! })).filter((x) => x.t).sort((a, b) => b.t.date.localeCompare(a.t.date));
  const single = items.filter((x) => x.i.total === 1 && x.i.amount > 0).reduce((s, x) => s + x.i.amount, 0);
  const parcels = items.filter((x) => x.i.total > 1 && x.i.amount > 0).reduce((s, x) => s + x.i.amount, 0);
  const credits = items.filter((x) => x.i.amount < 0).reduce((s, x) => s + x.i.amount, 0);
  const prepaid = inv.payments.filter((p) => p.date < inv.closing).reduce((s, p) => s + p.amount, 0);

  const mark = (paid: boolean) => action('PUT', `/cards/${cv.card.id}/invoices/${inv.key}/paid`, { paid }, paid ? 'Fatura marcada como paga' : 'Marcação removida')
    .catch((e) => toast(e.message, 'error'));
  const removePayment = async (id: number) => {
    if (await confirm({ title: 'Excluir pagamento?', message: 'O valor volta para a conta e a fatura fica em aberto novamente.', confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/transactions/${id}`, undefined, 'Pagamento excluído').catch((e) => toast(e.message, 'error'));
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Faturas" />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {ledger.cards.map((c) => (
          <button key={c.card.id} onClick={() => go(c.card.id)}
            className={cn('flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm transition', c.card.id === cv.card.id ? 'border-accent/50 bg-accent-soft text-fg' : 'border-line text-muted hover:text-fg')}>
            <span className="h-3 w-5 rounded-[3px]" style={{ background: c.card.color }} />{c.card.issuer} {c.card.name}
            {c.toPay.length > 0 && <span className={cn('size-1.5 rounded-full', c.toPay.some((i) => i.status === 'overdue') ? 'bg-danger' : 'bg-warn')} />}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        <InvoiceStrip invoices={cv.invoices} selected={inv.key} currentKey={cv.current.key} onSelect={(key) => go(cv.card.id, key)} />

        <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto]">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted">Fatura de {monthLabel(inv.key, true).toLowerCase()}</span>
              <Badge tone={st.tone}>{st.label}</Badge>
              {inv.markedPaid && <Badge>marcada por você</Badge>}
            </div>
            <Money value={inv.total} className="mt-2 block text-4xl font-semibold tracking-tight" />
            <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-4">
              <Info label="Fechamento" value={fmtDate(inv.closing)} />
              <Info label="Vencimento" value={fmtDate(inv.due)} />
              <Info label="Pago" value={<Money value={inv.paid} tone={inv.paid ? 'income' : undefined} />} />
              <Info label="Restante" value={<Money value={inv.remaining} />} />
              {prepaid > 0 && <Info label="Pago antes do fechamento" value={<Money value={prepaid} tone="income" />} />}
              {prepaid > 0 && <Info label="Valor final da fatura" value={<Money value={inv.total + inv.carried - prepaid} />} />}
              <Info label="Compras" value={`${items.length}`} />
              <Info label="À vista" value={<Money value={single} />} />
              <Info label="Parcelas do mês" value={<Money value={parcels} />} />
              {credits < 0 && <Info label="Estornos" value={<Money value={credits} tone="income" />} />}
              {inv.carried < 0 && <Info label="Crédito da fatura anterior" value={<Money value={inv.carried} tone="income" />} />}
            </div>
          </div>
          <div className="flex flex-col gap-3 md:w-60">
            {inv.limitAtClosing != null && (
              <div className="rounded-xl border border-line p-4 text-sm">
                <p className="text-xs text-muted">Limite no fechamento desta fatura</p>
                <p className="mt-1"><Money value={inv.limitAtClosing} className="font-semibold" /></p>
                {inv.usedAtClosing != null && <p className="text-xs text-muted">utilizado <Money value={inv.usedAtClosing} /> · {inv.usedAtClosing > inv.limitAtClosing ? <span className="text-danger">acima do limite</span> : <>disponível <Money value={inv.limitAtClosing - inv.usedAtClosing} /></>}</p>}
              </div>
            )}
            <div className="rounded-xl border border-line p-4 text-sm">
              <p className="text-xs text-muted">Limite do cartão hoje</p>
              <p className="mt-1">Disponível <Money value={cv.available} tone="income" className="font-semibold" /></p>
              <p className="text-xs text-muted">de <Money value={cv.card.credit_limit} /></p>
            </div>
            {(inv.status === 'closed' || inv.status === 'overdue') && (
              <>
                <Button variant="primary" icon={CheckCircle2} onClick={() => mark(true)}>Marcar como paga</Button>
                <p className="text-xs text-muted">Só marca a fatura como paga. Não tira dinheiro de nenhuma conta: o pagamento entra quando você importar o extrato.</p>
              </>
            )}
            {inv.markedPaid && (
              <>
                <Button icon={Undo2} onClick={() => mark(false)}>Desmarcar como paga</Button>
                {inv.unpaidRecorded > 0 && <p className="text-xs text-muted">Pagamento ainda não registrado: <Money value={inv.unpaidRecorded} />. Ele aparece aqui quando você importar o extrato da conta.</p>}
              </>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Compras desta fatura" icon={ReceiptText} />
          {items.length === 0 ? <EmptyState icon={ReceiptText} title="Nenhuma compra nesta fatura" /> : (
            <div className="divide-y divide-line pb-2">
              {items.map(({ i, t }) => {
                const cat = t.category_id ? ledger.catById.get(t.category_id) : null;
                return (
                  <button key={i.id} onClick={() => openTx(t)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-2/50">
                    <CategoryIcon category={cat} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium" title={t.description}>{ledger.nameOf(t)}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {fmtDate(t.date)}{cat ? ` · ${cat.name}` : ''}{i.total > 1 ? <> · total <Money value={t.amount} /></> : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <Money value={-i.amount} tone={i.amount < 0 ? 'income' : undefined} signed={i.amount < 0} className="block text-sm font-semibold" />
                      {i.amount < 0
                        ? <Badge tone="accent">{i.number > 0 ? (i.total > 1 ? `Parcela ${i.number}/${i.total} cancelada` : 'Compra cancelada') : 'Estorno'}</Badge>
                        : i.total > 1 ? <Badge>Parcela {i.number}/{i.total}</Badge> : <Badge>À vista</Badge>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Pagamentos" icon={Wallet} />
          {inv.payments.length === 0 ? <EmptyState icon={Wallet} title="Nenhum pagamento registrado" /> : (
            <div className="divide-y divide-line pb-2">
              {inv.payments.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{fmtDate(p.date)}</p>
                    <p className="truncate text-xs text-muted">{p.account_id ? ledger.accById.get(p.account_id)?.name : ''}</p>
                  </div>
                  <Money value={p.amount} className="text-sm font-semibold" />
                  <IconButton icon={Trash2} label="Excluir pagamento" className="hover:text-danger" onClick={() => removePayment(p.id)} />
                </div>
              ))}
            </div>
          )}
          <div className="border-t border-line px-5 py-4">
            <p className="mb-2 text-xs font-medium text-muted">Próximas faturas</p>
            <div className="space-y-1.5">
              {cv.invoices.filter((i) => i.key > inv.key).slice(0, 6).map((i) => (
                <button key={i.key} onClick={() => go(cv.card.id, i.key)} className="flex w-full justify-between text-sm hover:text-accent">
                  <span>{monthLabel(i.key)}</span><Money value={i.total} />
                </button>
              ))}
              {!cv.invoices.some((i) => i.key > inv.key) && <p className="text-xs text-muted">Sem parcelas futuras.</p>}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

const Info = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div><p className="text-xs text-muted">{label}</p><p className="num mt-0.5 font-medium">{value}</p></div>
);
