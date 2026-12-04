import { Plus, Trash2, Users } from 'lucide-react';
import { Button, IconButton, Input, MoneyInput, Select } from './ui.tsx';
import { centsToInput, money } from '../lib/format.ts';
import { parseMoney, type Person, type PersonLink } from '../../shared/finance.ts';

export interface PersonRow { person: string; name: string; amount: string }
const NEW = 'new';
const empty = (): PersonRow => ({ person: '', name: '', amount: '' });

export const peopleInit = (links: PersonLink[]) => ({
  split: links.length > 0,
  people: links.length ? links.map((l) => ({ person: String(l.person_id), name: '', amount: centsToInput(l.amount) })) : [empty()],
});

export function checkPeopleRows(rows: PersonRow[], total: number) {
  const out = rows.map((r) => {
    const amount = parseMoney(r.amount);
    if (!r.person || (r.person === NEW && !r.name.trim())) throw new Error('Escolha a pessoa (ou digite o nome da nova)');
    if (!amount || amount <= 0) throw new Error('Informe o valor de cada pessoa');
    return { person_id: r.person === NEW ? null : Number(r.person), name: r.name.trim(), amount };
  });
  if (out.reduce((s, r) => s + r.amount, 0) > total) throw new Error('A soma das pessoas passa do valor da transação');
  return out;
}

export function PeopleSplit({ kind, total, people, split, onSplit, rows, onRows }: {
  kind: 'expense' | 'income'; total: number; people: Person[]; split: boolean; onSplit: (v: boolean) => void; rows: PersonRow[]; onRows: (v: PersonRow[]) => void;
}) {
  const expense = kind === 'expense';
  const setRow = (i: number, p: Partial<PersonRow>) => onRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const sum = rows.reduce((s, r) => s + (parseMoney(r.amount) ?? 0), 0);
  const splitEqually = () => { const each = Math.floor(total / (rows.length + 1)); onRows(rows.map((r) => ({ ...r, amount: centsToInput(each) }))); };

  if (!split) return (
    <button type="button" onClick={() => onSplit(true)} className="flex items-center gap-1.5 text-xs text-muted hover:text-fg">
      <Users className="size-3.5" /> {expense ? 'Parte é de outra pessoa (ela vai te pagar)' : 'É alguém te pagando de volta'}
    </button>
  );
  return (
    <div className="space-y-2 rounded-2xl border border-line p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted"><Users className="size-3.5" />{expense ? 'Quem vai te pagar esta parte' : 'Pagamento de volta de'}</span>
        <button type="button" onClick={() => { onSplit(false); onRows([empty()]); }} className="text-xs text-muted hover:text-fg">Remover</button>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_120px_auto] items-start gap-2">
          <div className="space-y-1.5">
            <Select aria-label="Pessoa" value={r.person} onChange={(e) => setRow(i, { person: e.target.value })}>
              <option value="">Escolha…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value={NEW}>+ Nova pessoa</option>
            </Select>
            {r.person === NEW && <Input aria-label="Nome da nova pessoa" placeholder="Nome (como aparece no Pix)" value={r.name} maxLength={120} onChange={(e) => setRow(i, { name: e.target.value })} />}
          </div>
          <MoneyInput aria-label="Valor da pessoa" value={r.amount} onChange={(v) => setRow(i, { amount: v })} />
          <IconButton icon={Trash2} label="Tirar esta pessoa" disabled={rows.length === 1} onClick={() => onRows(rows.filter((_, k) => k !== i))} />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" icon={Plus} onClick={() => onRows([...rows, empty()])}>Outra pessoa</Button>
        {expense && total > 0 && <>
          {rows.length === 1 && <Button type="button" size="sm" onClick={() => setRow(0, { amount: centsToInput(total) })}>Tudo é dela</Button>}
          <Button type="button" size="sm" onClick={splitEqually}>Dividir igualmente ({rows.length + 1} com você)</Button>
        </>}
        {total > 0 && <span className="ml-auto text-xs text-muted">{expense ? 'Sua parte' : 'Sua receita'}: <b className="text-fg">{money(Math.max(0, total - sum))}</b></span>}
      </div>
    </div>
  );
}
