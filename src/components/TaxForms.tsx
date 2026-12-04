import { useState, type ReactNode } from 'react';
import { Paperclip, Pencil, Trash2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, useAction } from '../lib/api.ts';
import { centsToInput, fmtDate, money } from '../lib/format.ts';
import { parseMoney } from '../../shared/finance.ts';
import {
  ASSET_CATS, DEDUCTION_CATS, GAIN_CATS, INCOME_CATS, INCOME_GROUPS, LIABILITY_CATS, maskDoc, type IncomeGroup, type TaxData,
} from '../../shared/tax.ts';
import { Button, Field, FormError, IconButton, Input, Modal, Select, Textarea, confirm, toast, useForm, cn } from './ui.tsx';

export const useTax = () => useQuery({ queryKey: ['tax'], queryFn: () => api<TaxData>('GET', '/tax') });

type FieldType = 'text' | 'money' | 'optmoney' | 'date' | 'select' | 'textarea' | 'doc';
export interface FieldDef { k: string; label: string; type: FieldType; options?: [string, string, string?][]; hint?: string; full?: boolean; required?: boolean; list?: (f: Record<string, string>) => string[] }
export type EntityKey = 'income' | 'deductions' | 'dependents' | 'assets' | 'liabilities' | 'gains';

const opts = (o: Record<string, string | { label: string }>): [string, string][] => Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : v.label]);
const incomeOpts: [string, string, string][] = Object.entries(INCOME_CATS).map(([k, v]) => [k, v.label, INCOME_GROUPS[v.group]]);

export const ENTITY: Record<EntityKey, { title: string; fields: FieldDef[]; link?: string }> = {
  income: {
    title: 'rendimento', link: 'income',
    fields: [
      { k: 'category', label: 'Natureza tributária', type: 'select', options: incomeOpts, full: true, hint: 'Confira no informe de rendimentos. Na dúvida, deixe “Não classificado”.' },
      { k: 'description', label: 'Descrição', type: 'text', required: true, full: true },
      { k: 'payer', label: 'Fonte pagadora', type: 'text' }, { k: 'payer_doc', label: 'CPF/CNPJ da fonte', type: 'doc' },
      { k: 'gross', label: 'Valor bruto (R$)', type: 'money', required: true }, { k: 'tax_withheld', label: 'Imposto retido/pago (R$)', type: 'money', hint: 'IRRF do informe ou carnê-leão pago' },
      { k: 'date', label: 'Data de recebimento', type: 'date' }, { k: 'notes', label: 'Observações', type: 'textarea', full: true },
    ],
  },
  deductions: {
    title: 'despesa', link: 'deduction',
    fields: [
      { k: 'category', label: 'Tipo', type: 'select', options: opts(DEDUCTION_CATS), full: true },
      { k: 'description', label: 'Descrição', type: 'text', required: true, full: true },
      { k: 'beneficiary', label: 'Beneficiário (titular ou dependente)', type: 'text', list: () => ['Titular'] },
      { k: 'provider', label: 'Prestador', type: 'text' }, { k: 'provider_doc', label: 'CPF/CNPJ do prestador', type: 'doc' },
      { k: 'amount', label: 'Valor pago (R$)', type: 'money', required: true }, { k: 'date', label: 'Data', type: 'date' },
      { k: 'payment_method', label: 'Forma de pagamento', type: 'text', list: () => ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Boleto', 'Transferência', 'Dinheiro'] },
      { k: 'notes', label: 'Observações', type: 'textarea', full: true },
    ],
  },
  dependents: {
    title: 'dependente',
    fields: [
      { k: 'name', label: 'Nome', type: 'text', required: true, full: true }, { k: 'cpf', label: 'CPF', type: 'doc' },
      { k: 'relationship', label: 'Parentesco', type: 'text', list: () => ['Filho(a)', 'Cônjuge/companheiro(a)', 'Pai/mãe', 'Enteado(a)', 'Irmão(ã)', 'Neto(a)'] },
      { k: 'birth_date', label: 'Nascimento', type: 'date' }, { k: 'notes', label: 'Observações', type: 'textarea', full: true },
    ],
  },
  assets: {
    title: 'bem ou direito', link: 'asset',
    fields: [
      { k: 'category', label: 'Tipo', type: 'select', options: opts(ASSET_CATS) },
      { k: 'code', label: 'Grupo e código', type: 'text', list: (f) => ASSET_CATS[f.category]?.codes ?? [], hint: 'Sugestões — confira no programa da Receita' },
      { k: 'description', label: 'Discriminação', type: 'textarea', required: true, full: true },
      { k: 'location', label: 'Instituição ou localização', type: 'text' }, { k: 'doc', label: 'CPF/CNPJ relacionado', type: 'doc' },
      { k: 'acquisition_date', label: 'Data de aquisição', type: 'date' }, { k: 'acquisition_value', label: 'Valor de aquisição (R$)', type: 'optmoney' },
      { k: 'prev_value', label: 'Situação em 31/12 do ano anterior', type: 'optmoney' }, { k: 'curr_value', label: 'Situação em 31/12 do ano', type: 'optmoney', hint: 'Valor de declaração (custo), não o de mercado' },
      { k: 'acquisition_form', label: 'Forma de aquisição', type: 'text', list: () => ['Compra à vista', 'Financiamento', 'Herança', 'Doação', 'Compra/aplicação'] },
      { k: 'disposal', label: 'Baixa no ano', type: 'select', options: [['', 'Nenhuma'], ['vendido', 'Vendido'], ['baixado', 'Baixado (doação, perda…)']] },
      { k: 'notes', label: 'Observações', type: 'textarea', full: true },
    ],
  },
  liabilities: {
    title: 'dívida', link: 'liability',
    fields: [
      { k: 'category', label: 'Tipo', type: 'select', options: opts(LIABILITY_CATS) }, { k: 'creditor', label: 'Credor', type: 'text' },
      { k: 'doc', label: 'CPF/CNPJ do credor', type: 'doc' }, { k: 'contract_date', label: 'Data de contratação', type: 'date' },
      { k: 'description', label: 'Discriminação', type: 'textarea', required: true, full: true },
      { k: 'original_value', label: 'Valor original (R$)', type: 'optmoney' }, { k: 'payments', label: 'Pagamentos no ano (R$)', type: 'money' },
      { k: 'prev_balance', label: 'Saldo em 31/12 do ano anterior', type: 'optmoney' }, { k: 'curr_balance', label: 'Saldo em 31/12 do ano', type: 'optmoney', hint: 'Saldo devedor, não a soma das parcelas pagas' },
      { k: 'notes', label: 'Observações', type: 'textarea', full: true },
    ],
  },
  gains: {
    title: 'operação', link: 'gain',
    fields: [
      { k: 'category', label: 'Tipo de ativo', type: 'select', options: opts(GAIN_CATS) }, { k: 'description', label: 'Descrição', type: 'text', required: true },
      { k: 'acquisition_date', label: 'Data de aquisição', type: 'date' }, { k: 'sale_date', label: 'Data da venda', type: 'date', required: true },
      { k: 'cost', label: 'Custo de aquisição (R$)', type: 'optmoney', hint: 'Em branco = pendente de apuração' }, { k: 'sale_value', label: 'Valor de venda (R$)', type: 'money', required: true },
      { k: 'fees', label: 'Custos e taxas (R$)', type: 'money' }, { k: 'tax_paid', label: 'Imposto retido/recolhido (R$)', type: 'money' },
      { k: 'notes', label: 'Observações', type: 'textarea', full: true },
    ],
  },
};

type Row = Record<string, unknown> & { id: number };
const toForm = (fields: FieldDef[], row: Row | null): Record<string, string> => Object.fromEntries(fields.map((f) => {
  const v = row?.[f.k];
  if (f.type === 'money' || f.type === 'optmoney') return [f.k, v == null ? '' : centsToInput(v as number)];
  if (f.type === 'select' && v == null) return [f.k, f.options?.[0]?.[0] ?? ''];
  return [f.k, v == null ? '' : String(v)];
}));
function toBody(fields: FieldDef[], form: Record<string, string>) {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const s = (form[f.k] ?? '').trim();
    if (f.type === 'money' || f.type === 'optmoney') {
      if (!s) { body[f.k] = f.type === 'optmoney' ? null : 0; continue; }
      const c = parseMoney(s);
      if (c == null || c < 0) throw new Error(`Valor inválido em “${f.label}”`);
      body[f.k] = c;
    } else if (f.type === 'date') body[f.k] = s || null;
    else if (f.k === 'disposal') body[f.k] = s || null;
    else body[f.k] = s;
  }
  return body;
}

export function EntityModal({ entity, row, year, onClose, extraList }: { entity: EntityKey; row: Row | null; year: number; onClose: () => void; extraList?: Record<string, string[]> }) {
  const def = ENTITY[entity];
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => toForm(def.fields, row), `${entity}-${row?.id ?? 'new'}`);
  const save = () => submit(async () => {
    const body = { ...toBody(def.fields, form), year, reviewed: 1 };
    if (row) await action('PUT', `/tax/${entity}/${row.id}`, body, 'Alterações salvas');
    else await action('POST', `/tax/${entity}`, body, 'Cadastrado');
    onClose();
  });
  const hint = entity === 'deductions' ? DEDUCTION_CATS[form.category]?.hint : undefined;
  return (
    <Modal open onClose={onClose} title={`${row ? 'Editar' : 'Novo'} ${def.title}`} subtitle={`Ano-calendário ${year} · exercício ${year + 1}`} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {def.fields.map((f) => {
          const list = [...(f.list?.(form) ?? []), ...(extraList?.[f.k] ?? [])];
          const id = `dl-${entity}-${f.k}`;
          const common = { value: form[f.k] ?? '', onChange: (e: { target: { value: string } }) => set(f.k, e.target.value) };
          return (
            <Field key={f.k} label={f.label + (f.required ? ' *' : '')} hint={f.k === 'category' && hint ? hint : f.hint} className={cn(f.full && 'sm:col-span-2')}>
              {f.type === 'select' ? (
                <Select {...common}>{f.options!.some((o) => o[2])
                  ? Object.values(INCOME_GROUPS).map((g) => <optgroup key={g} label={g}>{f.options!.filter((o) => o[2] === g).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>)
                  : f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
              ) : f.type === 'textarea' ? <Textarea {...common} rows={f.k === 'notes' ? 2 : 3} />
                : <><Input {...common} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type.includes('money') ? 'decimal' : undefined}
                  autoComplete="off" list={list.length ? id : undefined} placeholder={f.type === 'doc' ? '000.000.000-00 ou 00.000.000/0000-00' : f.type.includes('money') ? '0,00' : undefined} />
                  {list.length > 0 && <datalist id={id}>{list.map((o) => <option key={o} value={o} />)}</datalist>}</>}
            </Field>
          );
        })}
        <button type="submit" hidden />
      </form>
      <FormError error={error} />
    </Modal>
  );
}

export interface Col<T> { label: string; render: (r: T) => ReactNode; className?: string }
export function EntityTable<T extends { id: number }>({ entity, rows, cols, onEdit, docs, dupes, empty }: {
  entity: EntityKey; rows: T[]; cols: Col<T>[]; onEdit: (r: T) => void; docs?: Set<number>; dupes?: Set<number>; empty: ReactNode;
}) {
  const action = useAction();
  if (!rows.length) return <div className="px-5 py-8 text-center text-sm text-muted">{empty}</div>;
  const remove = async (r: T) => {
    if (await confirm({ title: `Excluir ${ENTITY[entity].title}?`, message: 'O lançamento sai só do módulo de Imposto de Renda; os dados financeiros originais não são alterados.', confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/tax/${entity}/${r.id}`, undefined, 'Excluído').catch((e) => toast(e.message, 'error'));
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-xs text-muted">{cols.map((c) => <th key={c.label} className={cn('px-3 py-2 font-medium first:pl-5', c.className)}>{c.label}</th>)}<th className="w-24" /></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className={cn('border-b border-line/60 last:border-0 hover:bg-surface-2/40', dupes?.has(r.id) && 'bg-warn/5')}>
            {cols.map((c) => <td key={c.label} className={cn('px-3 py-2 align-top first:pl-5', c.className)}>{c.render(r)}</td>)}
            <td className="whitespace-nowrap px-2 py-1 text-right">
              {docs && <span title={docs.has(r.id) ? 'Comprovante anexado' : 'Sem comprovante'}><Paperclip className={cn('mr-1 inline size-3.5', docs.has(r.id) ? 'text-accent' : 'text-muted/40')} /></span>}
              <IconButton icon={Pencil} label="Editar" onClick={() => onEdit(r)} /><IconButton icon={Trash2} label="Excluir" onClick={() => remove(r)} />
            </td>
          </tr>))}
        </tbody>
      </table>
    </div>
  );
}

export const Doc = ({ v }: { v: string }) => (v ? <span className="num text-xs text-muted">{maskDoc(v)}</span> : <span className="text-xs text-warn">sem CPF/CNPJ</span>);
export const Cents = ({ v }: { v: number | null | undefined }) => (v == null ? <span className="text-muted">—</span> : <span className="num">{money(v)}</span>);
export const DateCell = ({ v }: { v: string | null }) => <span className="text-muted">{v ? fmtDate(v) : '—'}</span>;
export const groupTone: Record<IncomeGroup, 'accent' | 'info' | 'warn' | 'danger'> = { tributavel: 'warn', isento: 'accent', exclusivo: 'info', pendente: 'danger' };

export function useEntityModal() {
  const [state, setState] = useState<{ entity: EntityKey; row: Row | null } | null>(null);
  return { state, open: (entity: EntityKey, row: Row | null = null) => setState({ entity, row }), close: () => setState(null) };
}
