import { createContext, useContext, useState, type ReactNode } from 'react';
import { useAction } from '../lib/api.ts';
import { useInvest, TX_LABEL, INCOME_LABEL, RATE_LABEL, parseDecimal, fmtQty, fmtUnit } from '../lib/invest.ts';
import { Button, Field, FormError, Input, Modal, MoneyInput, Segmented, Select, Textarea, useForm } from './ui.tsx';
import { centsToInput, money } from '../lib/format.ts';
import { parseMoney, todayISO } from '../../shared/finance.ts';
import { positionAt, type Investment, type InvTx, type InvIncome } from '../../shared/investments.ts';

type Open =
  | { kind: 'asset'; asset?: Investment }
  | { kind: 'movement'; initial?: Partial<InvTx> }
  | { kind: 'transfer'; from?: number }
  | { kind: 'income'; initial?: Partial<InvIncome> }
  | { kind: 'price'; investment: Investment }
  | { kind: 'event'; investment_id?: number };
const Ctx = createContext<(o: Open) => void>(() => {});
export const useInvModals = () => useContext(Ctx);

export function InvModalsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<(Open & { n: number }) | null>(null);
  const [n, setN] = useState(0);
  const close = () => setOpen(null);
  const show = (o: Open) => { setN(n + 1); setOpen({ ...o, n: n + 1 }); };
  return (
    <Ctx.Provider value={show}>
      {children}
      <AssetModal state={open?.kind === 'asset' ? open : null} onClose={close} />
      <MovementModal state={open?.kind === 'movement' ? open : null} onClose={close} />
      <TransferModal state={open?.kind === 'transfer' ? open : null} onClose={close} />
      <IncomeModal state={open?.kind === 'income' ? open : null} onClose={close} />
      <PriceModal state={open?.kind === 'price' ? open : null} onClose={close} />
      <EventModal state={open?.kind === 'event' ? open : null} onClose={close} />
    </Ctx.Provider>
  );
}

const money2 = (c: number | null | undefined) => (c == null ? '' : centsToInput(c));
const dec = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));
const cleanDec = (v: string) => v.replace(/[^\d.,]/g, '');

function AccountField({ value, onChange, label = 'Conta bancária (opcional)', hint }: { value: number | null; onChange: (v: number | null) => void; label?: string; hint?: string }) {
  const { data } = useInvest();
  return (
    <Field label={label} hint={hint}>
      <Select value={value ?? ''} onChange={(e) => onChange(Number(e.target.value) || null)}>
        <option value="">Não movimentar conta</option>
        {data?.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.institution ? ` · ${a.institution}` : ''}</option>)}
      </Select>
    </Field>
  );
}

function AssetModal({ state, onClose }: { state: { asset?: Investment; n: number } | null; onClose: () => void }) {
  const { invest } = useInvest();
  const action = useAction();
  const a = state?.asset;
  const { form, set, error, saving, submit } = useForm(() => ({
    name: a?.name ?? '', ticker: a?.ticker ?? '', class_id: a?.class_id ?? invest?.data.investment_classes[0]?.id ?? 1,
    institution: a?.institution_id ? invest?.instById.get(a.institution_id)?.name ?? '' : '',
    issuer: a?.issuer ?? '', rate_type: a?.rate_type ?? 'pos', cdi_pct: dec(a?.cdi_pct), fixed_rate: dec(a?.fixed_rate), index_name: a?.index_name ?? '',
    maturity: a?.maturity_date ?? '', liquidity: a?.liquidity ?? '', grace: a?.grace_date ?? '', start: a?.start_date ?? todayISO(), notes: a?.notes ?? '',
    qty: '', unit: '', amount: '', fees: '', account: null as number | null, currentUnit: '', currentValue: '',
  }), state?.n);
  const cls = invest?.classById.get(Number(form.class_id));
  const grp = cls?.grp ?? 'fixed';
  const byQty = grp === 'variable' || cls?.key === 'cripto';
  const qty = parseDecimal(form.qty), unit = parseDecimal(form.unit);
  const autoAmount = byQty && qty && unit != null ? Math.round(qty * unit * 100) : null;
  const save = () => submit(async () => {
    const num = (s: string) => (s.trim() ? parseDecimal(s) : null);
    const body: Record<string, unknown> = {
      name: form.name, ticker: form.ticker, class_id: Number(form.class_id), institution_name: form.institution, issuer: grp === 'fixed' ? form.issuer : '',
      rate_type: grp === 'fixed' ? form.rate_type : null, cdi_pct: grp === 'fixed' ? num(form.cdi_pct) : null, fixed_rate: grp === 'fixed' ? num(form.fixed_rate) : null,
      index_name: grp === 'fixed' && form.index_name ? form.index_name : null, maturity_date: form.maturity || null, liquidity: form.liquidity,
      grace_date: form.grace || null, start_date: form.start, notes: form.notes,
    };
    if (!a) {
      const amount = byQty ? autoAmount : parseMoney(form.amount);
      if (amount) body.initial = { quantity: byQty ? qty : null, unit_price: byQty && unit != null ? unit * 100 : null, amount, fees: parseMoney(form.fees) ?? 0, account_id: form.account };
      const cu = parseDecimal(form.currentUnit), cv = parseMoney(form.currentValue);
      if (byQty && cu != null) body.current = { unit_price: cu * 100, value: null };
      if (!byQty && cv) body.current = { unit_price: null, value: cv };
      await action('POST', '/inv/assets', body, 'Investimento cadastrado');
    } else await action('PUT', `/inv/assets/${a.id}`, body, 'Investimento atualizado');
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title={a ? 'Editar investimento' : 'Novo investimento'} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Classe">
            <Select value={form.class_id} onChange={(e) => set('class_id', Number(e.target.value))}>
              {(['fixed', 'variable', 'other'] as const).map((g) => (
                <optgroup key={g} label={{ fixed: 'Renda fixa', variable: 'Renda variável', other: 'Outros' }[g]}>
                  {invest?.data.investment_classes.filter((c) => c.grp === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Nome do ativo" className="sm:col-span-2"><Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={byQty ? 'Ex.: Petrobras PN' : 'Ex.: CDB Banco X 110% CDI'} /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={byQty ? 'Ticker' : 'Código (opcional)'}><Input value={form.ticker} onChange={(e) => set('ticker', e.target.value.toUpperCase())} placeholder={byQty ? 'PETR4' : ''} /></Field>
          <Field label="Instituição / corretora">
            <Input list="inv-institutions" value={form.institution} onChange={(e) => set('institution', e.target.value)} placeholder="Ex.: Inter, XP, Nubank" />
            <datalist id="inv-institutions">{invest?.data.investment_institutions.map((i) => <option key={i.id} value={i.name} />)}</datalist>
          </Field>
          <Field label="Data da primeira aplicação"><Input type="date" value={form.start} onChange={(e) => set('start', e.target.value)} /></Field>
        </div>
        {grp === 'fixed' && (
          <div className="space-y-3 rounded-2xl border border-line p-4">
            <p className="text-xs font-medium text-muted">Renda fixa</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Emissor"><Input value={form.issuer} onChange={(e) => set('issuer', e.target.value)} placeholder="Banco emissor / Tesouro" /></Field>
              <Field label="Tipo de rentabilidade">
                <Select value={form.rate_type ?? 'pos'} onChange={(e) => set('rate_type', e.target.value as 'pos')}>
                  {Object.entries(RATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              {form.rate_type === 'pos'
                ? <Field label="% do CDI"><Input value={form.cdi_pct} onChange={(e) => set('cdi_pct', cleanDec(e.target.value))} placeholder="110" inputMode="decimal" /></Field>
                : <Field label="Taxa (% a.a.)"><Input value={form.fixed_rate} onChange={(e) => set('fixed_rate', cleanDec(e.target.value))} placeholder="12,5" inputMode="decimal" /></Field>}
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              {form.rate_type === 'hibrido' && <Field label="Índice"><Input value={form.index_name} onChange={(e) => set('index_name', e.target.value)} placeholder="IPCA" /></Field>}
              <Field label="Vencimento"><Input type="date" value={form.maturity} onChange={(e) => set('maturity', e.target.value)} /></Field>
              <Field label="Liquidez"><Input value={form.liquidity} onChange={(e) => set('liquidity', e.target.value)} placeholder="Diária, no vencimento…" /></Field>
              <Field label="Carência até"><Input type="date" value={form.grace} onChange={(e) => set('grace', e.target.value)} /></Field>
            </div>
          </div>
        )}
        {!a && (
          <div className="space-y-3 rounded-2xl border border-line p-4">
            <p className="text-xs font-medium text-muted">Primeira aplicação (opcional — dá para registrar depois em Movimentações)</p>
            {byQty ? (
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Quantidade"><Input value={form.qty} onChange={(e) => set('qty', cleanDec(e.target.value))} inputMode="decimal" placeholder="100" /></Field>
                <Field label="Preço médio (R$)"><Input value={form.unit} onChange={(e) => set('unit', cleanDec(e.target.value))} inputMode="decimal" placeholder="32,50" /></Field>
                <Field label="Taxas"><MoneyInput value={form.fees} onChange={(v) => set('fees', v)} /></Field>
                <Field label="Valor investido"><Input value={autoAmount != null ? money(autoAmount) : ''} disabled /></Field>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Valor aplicado"><MoneyInput value={form.amount} onChange={(v) => set('amount', v)} /></Field>
                <Field label="Taxas"><MoneyInput value={form.fees} onChange={(v) => set('fees', v)} /></Field>
              </div>
            )}
            <AccountField value={form.account} onChange={(v) => set('account', v)} label="Saiu da conta (opcional)" hint="Se escolher, o valor sai do saldo da conta como aplicação — não conta como despesa." />
            {byQty
              ? <Field label="Preço atual (opcional)" hint="Digitado por você; aparece com fonte “manual” e a data de hoje."><Input value={form.currentUnit} onChange={(e) => set('currentUnit', cleanDec(e.target.value))} inputMode="decimal" placeholder="R$ por unidade" /></Field>
              : <Field label="Valor atual (opcional)" hint="Saldo bruto atual informado pela instituição."><MoneyInput value={form.currentValue} onChange={(v) => set('currentValue', v)} /></Field>}
          </div>
        )}
        <Field label="Observações"><Textarea value={form.notes} onChange={(e) => set('notes', e.target.value)} className="min-h-14" /></Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function MovementModal({ state, onClose }: { state: { initial?: Partial<InvTx>; n: number } | null; onClose: () => void }) {
  const { invest } = useInvest();
  const action = useAction();
  const i = state?.initial;
  const editing = !!i?.id;
  const { form, set, error, saving, submit } = useForm(() => ({
    investment_id: i?.investment_id ?? invest?.data.investments[0]?.id ?? 0, type: (i?.type ?? 'contribution') as InvTx['type'], date: i?.date ?? todayISO(),
    qty: dec(i?.quantity), unit: i?.unit_price != null ? dec(i.unit_price / 100) : '', amount: money2(i?.amount), fees: money2(i?.fees), account: i?.account_id ?? null, notes: i?.notes ?? '',
  }), state?.n);
  const asset = invest?.data.investments.find((x) => x.id === Number(form.investment_id));
  const pos = asset && invest ? positionAt(asset, invest.data, form.date) : null;
  const usesQty = form.type === 'buy' || form.type === 'sell';
  const qty = parseDecimal(form.qty), unit = parseDecimal(form.unit);
  const auto = usesQty && qty && unit != null ? Math.round(qty * unit * 100) : null;
  const save = () => submit(async () => {
    if (!asset) throw new Error('Cadastre um investimento primeiro');
    const body = { investment_id: asset.id, type: form.type, date: form.date, quantity: usesQty ? qty : null, unit_price: usesQty && unit != null ? unit * 100 : null,
      amount: usesQty ? auto : parseMoney(form.amount), fees: parseMoney(form.fees) ?? 0, account_id: form.type === 'reinvest' ? null : form.account, notes: form.notes };
    if (editing) await action('PUT', `/inv/movements/${i!.id}`, body, 'Movimentação atualizada');
    else await action('POST', '/inv/movements', body, 'Movimentação registrada');
    onClose();
  });
  const types = (['contribution', 'withdrawal', 'buy', 'sell', 'reinvest'] as const);
  return (
    <Modal open={!!state} onClose={onClose} title={editing ? 'Editar movimentação' : 'Nova movimentação'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ativo">
            <Select value={form.investment_id} onChange={(e) => set('investment_id', Number(e.target.value))}>
              {invest?.data.investments.map((x) => <option key={x.id} value={x.id}>{x.name}{x.ticker ? ` (${x.ticker})` : ''}</option>)}
            </Select>
          </Field>
          <Field label="Tipo"><Select value={form.type} onChange={(e) => set('type', e.target.value as InvTx['type'])}>{types.map((t) => <option key={t} value={t}>{TX_LABEL[t]}</option>)}</Select></Field>
        </div>
        {pos && <p className="text-xs text-muted">Posição em {form.date.split('-').reverse().join('/')}: {pos.usesQuantity ? `${fmtQty(pos.qty)} unid. · preço médio ${fmtUnit(pos.avgPrice)}` : `valor ${money(pos.value)}`}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Data"><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
          {usesQty ? <>
            <Field label="Quantidade"><Input value={form.qty} onChange={(e) => set('qty', cleanDec(e.target.value))} inputMode="decimal" /></Field>
            <Field label="Preço unitário (R$)"><Input value={form.unit} onChange={(e) => set('unit', cleanDec(e.target.value))} inputMode="decimal" /></Field>
          </> : <Field label="Valor" className="sm:col-span-2"><MoneyInput value={form.amount} onChange={(v) => set('amount', v)} /></Field>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Taxas e custos"><MoneyInput value={form.fees} onChange={(v) => set('fees', v)} /></Field>
          {usesQty && <Field label="Valor total"><Input value={auto != null ? money(auto) : ''} disabled /></Field>}
        </div>
        {form.type === 'reinvest'
          ? <p className="text-xs text-muted">Reinvestimento usa dinheiro de rendimentos que ficou na corretora: não movimenta conta bancária.</p>
          : <AccountField value={form.account} onChange={(v) => set('account', v)} label={form.type === 'buy' || form.type === 'contribution' ? 'Saiu da conta (opcional)' : 'Entrou na conta (opcional)'}
              hint={form.type === 'buy' || form.type === 'contribution' ? 'Sai do saldo da conta sem contar como despesa.' : 'Entra no saldo da conta sem contar como receita.'} />}
        <Field label="Observações"><Input value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function TransferModal({ state, onClose }: { state: { from?: number; n: number } | null; onClose: () => void }) {
  const { invest } = useInvest();
  const action = useAction();
  const list = invest?.data.investments ?? [];
  const { form, set, error, saving, submit } = useForm(() => ({ from: state?.from ?? list[0]?.id ?? 0, to: list.find((x) => x.id !== (state?.from ?? list[0]?.id))?.id ?? 0, date: todayISO(), amount: '', qtyOut: '', qtyIn: '', notes: '' }), state?.n);
  const save = () => submit(async () => {
    await action('POST', '/inv/transfer', { from_id: Number(form.from), to_id: Number(form.to), date: form.date, amount: parseMoney(form.amount) ?? 0,
      quantity_out: parseDecimal(form.qtyOut), quantity_in: parseDecimal(form.qtyIn), notes: form.notes }, 'Transferência registrada');
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title="Transferir entre investimentos" subtitle="Move valor de um ativo para outro sem passar pela conta bancária."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Transferir</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="De"><Select value={form.from} onChange={(e) => set('from', Number(e.target.value))}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          <Field label="Para"><Select value={form.to} onChange={(e) => set('to', Number(e.target.value))}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Data"><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Valor"><MoneyInput value={form.amount} onChange={(v) => set('amount', v)} /></Field>
          <Field label="Qtd. que sai" hint="Só para ativos com cotas"><Input value={form.qtyOut} onChange={(e) => set('qtyOut', cleanDec(e.target.value))} /></Field>
          <Field label="Qtd. que entra"><Input value={form.qtyIn} onChange={(e) => set('qtyIn', cleanDec(e.target.value))} /></Field>
        </div>
        <p className="text-xs text-muted">O valor transferido sai pelo valor de mercado do ativo de origem (realizando o resultado dele) e entra como custo no destino.</p>
        <FormError error={error} />
      </form>
    </Modal>
  );
}

function IncomeModal({ state, onClose }: { state: { initial?: Partial<InvIncome>; n: number } | null; onClose: () => void }) {
  const { invest } = useInvest();
  const action = useAction();
  const i = state?.initial;
  const { form, set, error, saving, submit } = useForm(() => ({
    investment_id: i?.investment_id ?? invest?.data.investments[0]?.id ?? 0, type: (i?.type ?? 'dividend') as InvIncome['type'], date: i?.date ?? todayISO(),
    gross: money2(i?.gross), tax: money2(i?.tax), status: (i?.status ?? 'received') as InvIncome['status'], account: i?.account_id ?? null, notes: i?.notes ?? '',
  }), state?.n);
  const g = parseMoney(form.gross) ?? 0, t = parseMoney(form.tax) ?? 0;
  const save = () => submit(async () => {
    const body = { investment_id: Number(form.investment_id), type: form.type, date: form.date, gross: g, tax: t, status: form.status, account_id: form.status === 'received' ? form.account : null, notes: form.notes };
    if (i?.id) await action('PUT', `/inv/income/${i.id}`, body, 'Rendimento atualizado');
    else await action('POST', '/inv/income', body, form.status === 'received' ? 'Rendimento registrado' : 'Rendimento previsto registrado');
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title={i?.id ? 'Editar rendimento' : 'Novo rendimento'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <Segmented value={form.status} onChange={(v) => set('status', v)} options={[{ value: 'received', label: 'Recebido' }, { value: 'expected', label: 'Previsto' }]} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ativo"><Select value={form.investment_id} onChange={(e) => set('investment_id', Number(e.target.value))}>{invest?.data.investments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
          <Field label="Tipo"><Select value={form.type} onChange={(e) => set('type', e.target.value as InvIncome['type'])}>{Object.entries(INCOME_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={form.status === 'received' ? 'Data de recebimento' : 'Data prevista'}><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Valor bruto"><MoneyInput value={form.gross} onChange={(v) => set('gross', v)} /></Field>
          <Field label="Impostos/retenções"><MoneyInput value={form.tax} onChange={(v) => set('tax', v)} /></Field>
          <Field label="Valor líquido"><Input value={money(Math.max(0, g - t))} disabled /></Field>
        </div>
        {form.status === 'received'
          ? <AccountField value={form.account} onChange={(v) => set('account', v)} label="Depositado na conta (opcional)" hint="Entra como receita na categoria Investimentos." />
          : <p className="text-xs text-muted">Previsto não mexe em saldo nem conta como recebido. Quando cair, edite e marque como recebido.</p>}
        <Field label="Observações"><Input value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <FormError error={error} />
      </form>
    </Modal>
  );
}

function PriceModal({ state, onClose }: { state: { investment: Investment; n: number } | null; onClose: () => void }) {
  const { invest } = useInvest();
  const action = useAction();
  const inv = state?.investment;
  const pos = inv && invest ? invest.positions.find((p) => p.investment.id === inv.id) : null;
  const { form, set, error, saving, submit } = useForm(() => ({ date: todayISO(), unit: '', value: '' }), state?.n);
  const save = () => submit(async () => {
    const item = pos?.usesQuantity ? { unit_price: (parseDecimal(form.unit) ?? NaN) * 100, value: null } : { unit_price: null, value: parseMoney(form.value) };
    if ((item.unit_price != null && !Number.isFinite(item.unit_price)) || (item.unit_price == null && !item.value)) throw new Error('Informe o valor');
    await action('POST', '/inv/prices', { items: [{ investment_id: inv!.id, date: form.date, ...item }] }, 'Cotação registrada');
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title={`Atualizar ${pos?.usesQuantity ? 'preço' : 'valor'} — ${inv?.name ?? ''}`} size="sm"
      subtitle="Valor digitado por você (fonte: manual). O histórico anterior é mantido."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <Field label="Data da cotação"><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
        {pos?.usesQuantity
          ? <Field label="Preço por unidade (R$)" hint={`Atual: ${fmtUnit(pos.lastPrice?.unit_price ?? null)}`}><Input value={form.unit} onChange={(e) => set('unit', cleanDec(e.target.value))} inputMode="decimal" /></Field>
          : <Field label="Valor total atual" hint="Saldo bruto do investimento nesta data."><MoneyInput value={form.value} onChange={(v) => set('value', v)} /></Field>}
        <FormError error={error} />
      </form>
    </Modal>
  );
}

function EventModal({ state, onClose }: { state: { investment_id?: number; n: number } | null; onClose: () => void }) {
  const { invest } = useInvest();
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({ investment_id: state?.investment_id ?? null as number | null, date: todayISO(), title: '', amount: '' }), state?.n);
  const save = () => submit(async () => {
    await action('POST', '/inv/events', { investment_id: form.investment_id, date: form.date, title: form.title, amount: parseMoney(form.amount) }, 'Evento adicionado');
    onClose();
  });
  return (
    <Modal open={!!state} onClose={onClose} title="Novo evento no calendário" size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <Field label="Título"><Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Data com da PETR4" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Data"><Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} /></Field>
          <Field label="Valor (opcional)"><MoneyInput value={form.amount} onChange={(v) => set('amount', v)} /></Field>
        </div>
        <Field label="Ativo (opcional)">
          <Select value={form.investment_id ?? ''} onChange={(e) => set('investment_id', Number(e.target.value) || null)}>
            <option value="">—</option>{invest?.data.investments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </Field>
        <FormError error={error} />
      </form>
    </Modal>
  );
}
