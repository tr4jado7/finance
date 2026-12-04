import { ArrowLeftRight, CreditCard, Undo2, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Tx } from '../../shared/finance.ts';
import type { Ledger } from '../lib/ledger.ts';
import { CategoryIcon } from './icons.tsx';
import { Badge, Money } from './ui.tsx';
import { fmtDate, monthLabel } from '../lib/format.ts';

export function txMeta(t: Tx, ledger: Ledger) {
  const acc = (id: number | null) => { const a = id ? ledger.accById.get(id) : null; return a ? a.name + (a.institution ? ` · ${a.institution}` : '') : '—'; };
  const card = t.card_id ? ledger.cardById.get(t.card_id) : null;
  const side = (id: number | null) => (id == null ? 'Investimentos' : acc(id));
  const where = t.type === 'transfer' ? `${side(t.account_id)} → ${side(t.to_account_id)}`
    : card ? `${card.issuer} ${card.name}` : acc(t.account_id);
  let status: { label: string; tone: 'accent' | 'muted' | 'warn' | 'info' } = { label: 'Efetivada', tone: 'muted' };
  if (t.card_id && (t.type === 'expense' || t.type === 'refund')) {
    const first = ledger.firstInvoice.get(t.id);
    status = { label: first ? `Fatura ${monthLabel(first)}` : 'Cartão', tone: 'info' };
  } else if (t.type === 'invoice_payment' && t.invoice_key) status = { label: `Fatura ${monthLabel(t.invoice_key)}`, tone: 'accent' };
  else if (t.date > ledger.today) status = { label: 'Agendada', tone: 'warn' };
  return { where, status, method: card ? 'Crédito' : t.type === 'transfer' ? 'Transferência' : 'Débito/conta' };
}

const SPECIAL: Partial<Record<Tx['type'], { icon: LucideIcon; color: string }>> = {
  transfer: { icon: ArrowLeftRight, color: '#64748b' },
  invoice_payment: { icon: CreditCard, color: '#7c3aed' },
};

export function TxIcon({ t, ledger }: { t: Tx; ledger: Ledger }) {
  const s = SPECIAL[t.type];
  if (s) return <span className="flex size-9 shrink-0 items-center justify-center rounded-xl" style={{ background: s.color + '1f', color: s.color }}><s.icon className="size-4" /></span>;
  if (t.type === 'refund') return <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"><Undo2 className="size-4" /></span>;
  return <CategoryIcon category={t.category_id ? ledger.catById.get(t.category_id) : null} />;
}

export function TxAmount({ t, className }: { t: Tx; className?: string }) {
  if (t.type === 'income' || t.type === 'refund') return <Money value={t.amount} signed tone="income" className={className} />;
  if (t.type === 'transfer' || t.type === 'invoice_payment') return <Money value={t.amount} className={className} />;
  return <Money value={-t.amount} className={className} />;
}

export function TxRow({ t, ledger, actions, onClick }: { t: Tx; ledger: Ledger; actions?: ReactNode; onClick?: () => void }) {
  const meta = txMeta(t, ledger);
  const cat = t.category_id ? ledger.catById.get(t.category_id) : null;
  return (
    <div className="group flex items-center gap-3 px-5 py-3 transition hover:bg-surface-2/50">
      <TxIcon t={t} ledger={ledger} />
      <button type="button" onClick={onClick} className="min-w-0 flex-1 text-left" disabled={!onClick}>
        <p className="truncate text-sm font-medium" title={t.description}>{ledger.nameOf(t)}</p>
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
          <span>{fmtDate(t.date)}</span>
          {cat && <><span>·</span><span className="truncate">{cat.name}</span></>}
          <span className="max-sm:hidden">·</span><span className="truncate max-sm:hidden">{meta.where}</span>
        </p>
      </button>
      <div className="flex flex-col items-end gap-1">
        <TxAmount t={t} className="text-sm font-semibold" />
        <span className="flex gap-1">
          {t.installments > 1 && <Badge>{t.installments}x</Badge>}
          <Badge tone={meta.status.tone}>{meta.status.label}</Badge>
        </span>
      </div>
      {actions}
    </div>
  );
}
