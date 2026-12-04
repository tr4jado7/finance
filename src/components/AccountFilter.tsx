import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Filter } from 'lucide-react';
import { Button } from './ui.tsx';
import type { Account, AppData } from '../../shared/finance.ts';

export function filterByAccounts(data: AppData, ids: Set<number>): AppData {
  const cards = data.cards.filter((c) => c.pay_account_id != null && ids.has(c.pay_account_id));
  const cardIds = new Set(cards.map((c) => c.id));
  return {
    ...data, accounts: data.accounts.filter((a) => ids.has(a.id)), cards,
    transactions: data.transactions.filter((t) => ids.has(t.account_id ?? 0) || ids.has(t.to_account_id ?? 0) || cardIds.has(t.card_id ?? 0)),
    installments: data.installments.filter((i) => cardIds.has(i.card_id)),
  };
}

export function useAccountSelection(storageKey: string, accounts: Account[] | undefined) {
  const [picked, setPicked] = useState<number[]>(() => { try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]'); } catch { return []; } });
  const valid = (accounts ?? []).length ? picked.filter((id) => accounts!.some((a) => a.id === id)) : [];
  const filtered = valid.length > 0 && valid.length < (accounts?.length ?? 0);
  const ids = useMemo(() => new Set(filtered ? valid : []), [filtered, valid.join()]);
  const pick = (next: number[]) => { setPicked(next); localStorage.setItem(storageKey, JSON.stringify(next)); };
  return { selected: filtered ? valid : [], filtered, ids, pick };
}

export function AccountFilter({ accounts, selected, onChange, align = 'right' }: { accounts: Account[]; selected: number[]; onChange: (ids: number[]) => void; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', close); window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  const all = !selected.length;
  const label = all ? 'Todas as contas' : selected.length === 1 ? accounts.find((a) => a.id === selected[0])?.name ?? '1 conta' : `${selected.length} contas`;
  const toggle = (id: number) => {
    const cur = all ? accounts.map((a) => a.id) : selected;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onChange(next.length === accounts.length ? [] : next);
  };
  return (
    <div ref={ref} className="relative">
      <Button size="sm" icon={Filter} variant={all ? 'secondary' : 'primary'} onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true">
        {label}<ChevronDown className="size-3.5" />
      </Button>
      {open && (
        <div className={`animate-pop absolute z-20 mt-2 w-64 rounded-2xl border border-line bg-surface p-2 shadow-soft ${align === 'right' ? 'right-0' : 'left-0'}`} role="menu">
          <button className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2" onClick={() => onChange([])}>
            <input type="checkbox" readOnly checked={all} className="pointer-events-none" />Todas as contas</button>
          <div className="my-1 border-t border-line" />
          {accounts.map((a) => (
            <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
              <input type="checkbox" checked={all || selected.includes(a.id)} onChange={() => toggle(a.id)} />
              <span className="size-2 rounded-full" style={{ background: a.color }} /><span className="flex-1 truncate">{a.name}</span>
            </label>
          ))}
          <p className="mt-1 border-t border-line px-2 pt-2 text-[11px] text-muted">Cartões entram junto com a conta que paga a fatura.</p>
        </div>
      )}
    </div>
  );
}
