import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Copy, Download, Pencil, Plus, Search, Trash2, Undo2, Upload, Receipt, FilterX, Wand2 } from 'lucide-react';
import { CategorizeModal } from '../components/CategorizeModal.tsx';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { usePeriod } from '../lib/period.tsx';
import { Button, Card, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, Money, PageHeader, PageSkeleton, Select, Badge, Toggle, confirm, toast, useForm } from '../components/ui.tsx';
import { TxRow, txMeta } from '../components/TxRow.tsx';
import { useTxModal } from '../components/TransactionModal.tsx';
import { TX_TYPES, csvMoney, downloadFile, fmtDate, toCSV } from '../lib/format.ts';
import { othersShare, ownAmount, type Tx } from '../../shared/finance.ts';
import { parseStatement, type ParsedStatement } from '../../shared/statement.ts';
import type { ParsedInvoice } from '../../shared/invoicePdf.ts';
import { api, ApiError } from '../lib/api.ts';
import { monthLabel } from '../lib/format.ts';

const PAGE = 100;

export default function Transactions() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const period = usePeriod();
  const openTx = useTxModal();
  const action = useAction();
  const [params, setParams] = useSearchParams();
  const [f, setF] = useState({ type: '', category: '', account: '', card: '', method: '', sort: 'date-desc' });
  const [limit, setLimit] = useState(PAGE);
  const [importing, setImporting] = useState(false);
  const [categorizing, setCategorizing] = useState(false);
  const q = params.get('q') ?? '';
  const setQ = (v: string) => setParams(v ? { q: v } : {}, { replace: true });

  const rows = useMemo(() => {
    if (!data || !ledger) return [];
    const needle = q.trim().toLowerCase();
    const out = data.transactions.filter((t) => {
      if (t.date < period.from || t.date > period.to) return false;
      if (f.type && t.type !== f.type) return false;
      if (f.category && String(t.category_id) !== f.category) return false;
      if (f.account && String(t.account_id) !== f.account && String(t.to_account_id) !== f.account) return false;
      if (f.card && String(t.card_id) !== f.card) return false;
      if (f.method === 'credit' && !t.card_id) return false;
      if (f.method === 'debit' && (t.card_id || t.type === 'transfer')) return false;
      if (needle) {
        const cat = t.category_id ? ledger.catById.get(t.category_id)?.name ?? '' : '';
        if (!`${ledger.nameOf(t)} ${t.description} ${t.notes} ${cat}`.toLowerCase().includes(needle)) return false;
      }
      return true;
    });
    const [key, dir] = f.sort.split('-');
    out.sort((a, b) => (key === 'date' ? a.date.localeCompare(b.date) || a.id - b.id : a.amount - b.amount) * (dir === 'asc' ? 1 : -1));
    return out;
  }, [data, ledger, q, f, period.from, period.to]);

  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;

  const shares = othersShare(data);
  const totals = rows.reduce((s, t) => {
    if (t.type === 'income') s.in += ownAmount(t, shares);
    else if (t.type === 'expense') s.out += ownAmount(t, shares);
    else if (t.type === 'refund') s.out -= t.amount;
    return s;
  }, { in: 0, out: 0 });
  const filtered = !!(q || f.type || f.category || f.account || f.card || f.method);
  const refundedOf = (id: number) => data.transactions.filter((t) => t.refund_of === id).reduce((s, t) => s + t.amount, 0);

  const remove = async (t: Tx) => {
    const extra = t.installments > 1 ? ` As ${t.installments} parcelas serão removidas das faturas.` : '';
    const refunds = data.transactions.some((r) => r.refund_of === t.id) ? ' Os estornos ligados a ela também serão excluídos.' : '';
    if (await confirm({ title: 'Excluir transação?', message: `"${ledger.nameOf(t)}" será excluída definitivamente.${extra}${refunds}`, confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/transactions/${t.id}`, undefined, 'Transação excluída').catch((e) => toast(e.message, 'error'));
  };

  const exportCSV = () => {
    const header = ['Data', 'Nome', 'Descrição original', 'Tipo', 'Categoria', 'Forma de pagamento', 'Conta/Cartão', 'Parcelas', 'Valor', 'Status', 'Observações'];
    const lines = rows.map((t) => {
      const m = txMeta(t, ledger);
      const sign = t.type === 'income' || t.type === 'refund' ? 1 : t.type === 'expense' ? -1 : 0;
      return [fmtDate(t.date), ledger.nameOf(t), t.description, TX_TYPES[t.type], t.category_id ? ledger.catById.get(t.category_id)?.name : '', m.method, m.where, t.installments, csvMoney(sign ? sign * t.amount : t.amount), m.status.label, t.notes];
    });
    downloadFile(`transacoes-${period.from}-a-${period.to}.csv`, toCSV([header, ...lines]));
  };

  const sel = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); setLimit(PAGE); } });

  return (
    <div>
      <PageHeader title="Transações" subtitle={`${period.label} · ${rows.length} ${rows.length === 1 ? 'lançamento' : 'lançamentos'}`}
        actions={<>
          <Button icon={Upload} onClick={() => setImporting(true)}>Importar</Button>
          <Button icon={Wand2} onClick={() => setCategorizing(true)}>Categorizar</Button>
          <Button icon={Download} onClick={exportCSV} disabled={!rows.length}>Exportar CSV</Button>
          <Button variant="primary" icon={Plus} onClick={() => openTx()}>Nova transação</Button>
        </>} />

      <Card className="mb-4 p-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <div className="relative sm:col-span-2 2xl:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar descrição, categoria…" className="pl-9" aria-label="Buscar" />
          </div>
          <Select {...sel('type')} aria-label="Tipo">
            <option value="">Todos os tipos</option>
            {Object.entries(TX_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select {...sel('category')} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {(['expense', 'income'] as const).map((k) => <optgroup key={k} label={k === 'expense' ? 'Despesas' : 'Receitas'}>
              {data.categories.filter((c) => c.kind === k).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
          </Select>
          <Select {...sel('method')} aria-label="Forma de pagamento">
            <option value="">Débito e crédito</option><option value="debit">Débito / conta</option><option value="credit">Cartão de crédito</option>
          </Select>
          <Select value={f.card ? `c${f.card}` : f.account ? `a${f.account}` : ''} aria-label="Conta ou cartão"
            onChange={(e) => { const v = e.target.value; setF({ ...f, account: v.startsWith('a') ? v.slice(1) : '', card: v.startsWith('c') ? v.slice(1) : '' }); }}>
            <option value="">Todas as contas e cartões</option>
            <optgroup label="Contas">{data.accounts.map((a) => <option key={a.id} value={`a${a.id}`}>{a.name} · {a.institution}</option>)}</optgroup>
            <optgroup label="Cartões">{data.cards.map((c) => <option key={c.id} value={`c${c.id}`}>{c.issuer} {c.name}</option>)}</optgroup>
          </Select>
          <Select {...sel('sort')} aria-label="Ordenar">
            <option value="date-desc">Mais recentes</option><option value="date-asc">Mais antigas</option>
            <option value="amount-desc">Maior valor</option><option value="amount-asc">Menor valor</option>
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          <span>Receitas <Money value={totals.in} tone="income" className="font-medium" /></span>
          <span>Despesas <Money value={totals.out} className="font-medium text-fg" /></span>
          <span className="text-muted/80">Pagamentos de fatura e transferências não entram nesses totais.</span>
          {filtered && <button onClick={() => { setF({ type: '', category: '', account: '', card: '', method: '', sort: f.sort }); setQ(''); }} className="ml-auto flex items-center gap-1 hover:text-fg"><FilterX className="size-3.5" />Limpar filtros</button>}
        </div>
      </Card>

      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={Receipt} title={filtered ? 'Nenhuma transação com esses filtros' : 'Nenhuma transação neste período'}
            text={filtered ? 'Tente outro termo ou limpe os filtros.' : 'Escolha outro período no topo ou adicione uma transação.'}
            action={!filtered && <Button variant="primary" icon={Plus} onClick={() => openTx()}>Nova transação</Button>} />
        ) : (
          <div className="divide-y divide-line py-1">
            {rows.slice(0, limit).map((t) => (
              <TxRow key={t.id} t={t} ledger={ledger} onClick={() => openTx(t)} actions={
                <div className="flex shrink-0 gap-0.5 sm:opacity-40 sm:transition sm:group-hover:opacity-100">
                  <IconButton icon={Pencil} label="Editar" onClick={() => openTx(t)} />
                  {(t.type === 'expense' || t.type === 'income' || t.type === 'transfer') &&
                    <IconButton icon={Copy} label="Duplicar" className="max-sm:hidden" onClick={() => openTx({ ...t, id: undefined, date: ledger.today })} />}
                  {t.type === 'expense' && refundedOf(t.id) < t.amount &&
                    <IconButton icon={Undo2} label="Registrar estorno" className="max-sm:hidden" onClick={() => openTx({ type: 'refund', refund_of: t.id, description: `Estorno — ${t.description}`, amount: t.amount - refundedOf(t.id), date: ledger.today })} />}
                  <IconButton icon={Trash2} label="Excluir" className="hover:text-danger" onClick={() => remove(t)} />
                </div>
              } />
            ))}
            {rows.length > limit && (
              <div className="p-3 text-center"><Button variant="ghost" onClick={() => setLimit(limit + PAGE)}>Mostrar mais ({rows.length - limit} restantes)</Button></div>
            )}
          </div>
        )}
      </Card>
      <ImportModal open={importing} onClose={() => setImporting(false)} />
      <CategorizeModal open={categorizing} onClose={() => setCategorizing(false)} />
    </div>
  );
}

type Choice = string;

function InvoicePreview({ invoice: inv, card, updateCard, onUpdateCard }: { invoice: ParsedInvoice; card?: { closing_day: number; due_day: number }; updateCard: boolean; onUpdateCard: (v: boolean) => void }) {
  const purchases = inv.items.filter((i) => !i.credit);
  const credits = inv.items.filter((i) => i.credit);
  const parcels = purchases.filter((i) => i.installment);
  const daysDiffer = !!card && ((inv.closingDay !== null && inv.closingDay !== card.closing_day) || inv.dueDay !== card.due_day);
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-sm">
        <p>Fatura {inv.bank} de <strong>{monthLabel(inv.invoiceKey, true).toLowerCase()}</strong> · total <Money value={inv.total} className="font-semibold" /></p>
        <p className="mt-1">{purchases.length} compras{parcels.length ? `, das quais ${parcels.length} parceladas (cada uma vira uma compra em N vezes, sem repetir nas próximas faturas)` : ''}.</p>
        <p className={`mt-1 text-xs ${inv.totalMatches ? 'text-accent' : 'text-warn'}`}>
          {inv.totalMatches ? `✓ Todas as compras foram lidas${inv.charges !== null ? ' (soma confere com "Despesas do mês")' : ''}.` : 'Atenção: a soma das linhas lidas não confere com a fatura. Confira depois de importar.'}
        </p>
        {inv.ai && <p className="mt-1 text-xs text-warn">Lida pela IA: ela pode errar. Confira as compras na fatura do cartão depois de importar.</p>}
        {inv.prepaid ? <p className="mt-1 text-xs text-muted">Valor antecipado nesta fatura: <Money value={inv.prepaid} /> (pagamentos antes do fechamento e estornos).</p> : null}
      </div>
      {credits.length > 0 && (
        <div className="rounded-xl border border-line p-3 text-xs text-muted">
          <p className="mb-1 font-medium text-fg">Créditos da fatura ({credits.length})</p>
          {credits.map((c, i) => <p key={i}>{c.description}{c.installment ? ` (${c.installment.number}/${c.installment.total})` : ''} · <Money value={c.amount} /> — {c.payment ? 'pagamento: não importado (vem do extrato da conta)' : 'estorno: será ligado à compra original e cancela as parcelas dela'}</p>)}
        </div>
      )}
      {daysDiffer && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
          <span className="text-sm">Ajustar o cartão para fechamento dia {inv.closingDay ?? card!.closing_day} e vencimento dia {inv.dueDay}
            <span className="block text-xs text-muted">Hoje está com fechamento dia {card!.closing_day} e vencimento dia {card!.due_day}. Isso afeta compras lançadas à mão.</span>
          </span>
          <Toggle checked={updateCard} onChange={onUpdateCard} label="Ajustar datas do cartão" />
        </div>
      )}
    </div>
  );
}

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useLedger();
  const action = useAction();
  const { form, set, setForm, error, setError, saving, submit } = useForm(() => ({
    target: data?.accounts[0] ? `a${data.accounts[0].id}` : data?.cards[0] ? `c${data.cards[0].id}` : '', parsed: null as ParsedStatement | null,
    invest: 'skip' as Choice, payments: {} as Record<string, Choice>, setOpening: false,
    invoice: null as ParsedInvoice | null, updateCard: false, aiPdf: '', aiLoading: false,
    result: null as { imported: number; duplicates: number; ignored: number } | null,
  }), open);
  const isCard = form.target.startsWith('c');
  const targetId = Number(form.target.slice(1));
  const rows = form.parsed?.rows ?? [];
  const investRows = isCard ? [] : rows.filter((r) => r.kind === 'investment');
  const payGroups = isCard ? [] : [...new Set(rows.filter((r) => r.kind === 'card_payment').map((r) => r.group))];
  const otherAccounts = data?.accounts.filter((a) => a.id !== targetId) ?? [];

  const aiReady = data?.settings.openrouter_key_set === '1';
  const applyInvoice = (invoice: ParsedInvoice) => {
    const card = data?.cards.find((c) => c.id === targetId);
    const differs = !!card && ((invoice.closingDay !== null && invoice.closingDay !== card.closing_day) || invoice.dueDay !== card.due_day);
    setForm((f) => ({ ...f, invoice, updateCard: differs, aiPdf: '' }));
  };
  const readWithAi = async () => {
    setError('');
    set('aiLoading', true);
    try { applyInvoice(await api<ParsedInvoice>('POST', '/invoice-pdf', { data: form.aiPdf, ai: true })); }
    catch (e) { setError((e as Error).message); }
    finally { set('aiLoading', false); }
  };

  const onFile = async (file?: File) => {
    if (!file || !data) return;
    setError('');
    if (file.name.toLowerCase().endsWith('.pdf')) {
      setForm((f) => ({ ...f, parsed: null, invoice: null, result: null, aiPdf: '' }));
      let pdf = '';
      try {
        if (!isCard) throw new Error(data.cards.length ? 'Fatura em PDF: escolha o cartão em Destino e selecione o arquivo de novo.' : 'Fatura em PDF: cadastre o cartão primeiro (Cartões → Novo cartão).');
        const dataUrl = await new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = fail; r.readAsDataURL(file); });
        pdf = dataUrl.slice(dataUrl.indexOf(',') + 1);
        applyInvoice(await api<ParsedInvoice>('POST', '/invoice-pdf', { data: pdf }));
      } catch (e) {
        if (e instanceof ApiError && e.status === 422) set('aiPdf', pdf);
        else setError((e as Error).message);
      }
      return;
    }
    try {
      const parsed = parseStatement(await file.text());
      const inv = otherAccounts.find((a) => a.type === 'investment') ?? otherAccounts.find((a) => a.type === 'savings');
      const payments: Record<string, Choice> = {};
      for (const g of new Set(parsed.rows.filter((r) => r.kind === 'card_payment').map((r) => r.group))) {
        const c = data.cards.find((c) => g.includes(c.issuer.toLowerCase()) || g.includes(c.name.toLowerCase())) ?? (data.cards.length === 1 ? data.cards[0] : null);
        payments[g] = c ? `c${c.id}` : 'skip';
      }
      const hasEarlier = parsed.rows.length > 0 && data.transactions.some((t) => (t.account_id === targetId || t.to_account_id === targetId) && t.date < parsed.rows.reduce((m, r) => (r.date < m ? r.date : m), '9999'));
      setForm((f) => ({ ...f, parsed, result: null, invest: inv ? `a${inv.id}` : 'skip', payments, setOpening: parsed.openingBalance !== null && !hasEarlier }));
    } catch (e) { setError((e as Error).message); set('parsed', null); }
  };

  const run = () => submit(async () => {
    if (form.invoice) {
      const inv = form.invoice;
      const card = data?.cards.find((c) => c.id === targetId);
      if (!card) throw new Error('Escolha o cartão de destino.');
      const lines = inv.items.filter((i) => !i.payment);
      const res = await action<{ imported: number; duplicates: number; refunds: number; unmatched: string[] }>('POST', '/import-invoice', {
        card_id: card.id, invoice_key: inv.invoiceKey, closing_date: inv.closingDate, due_date: inv.dueDate, credit_limit: inv.creditLimit, used_at_closing: inv.usedAtClosing,
        items: lines.map(({ date, description, amount, installment, credit }) => ({ date, description, amount, installment, credit })),
      });
      if (form.updateCard) await action('PUT', `/cards/${card.id}`, { ...card, closing_day: inv.closingDay ?? card.closing_day, due_day: inv.dueDay });
      toast(res.refunds ? `Fatura importada com ${res.refunds} estorno(s)` : 'Fatura importada');
      if (res.unmatched.length) setError(`Estornos sem compra correspondente (registre manualmente): ${res.unmatched.join(', ')}`);
      set('result', { imported: res.imported + res.refunds, duplicates: res.duplicates, ignored: inv.items.length - lines.length + res.unmatched.length });
      return;
    }
    if (!rows.length) throw new Error('Escolha um arquivo com lançamentos válidos.');
    if (investRows.length && form.invest === `a${targetId}`) throw new Error('Escolha para qual conta vão as aplicações e resgates.');
    let skipped = 0;
    const out = rows.flatMap((r) => {
      const choice = isCard ? 'plain' : r.kind === 'investment' ? form.invest : r.kind === 'card_payment' ? form.payments[r.group] ?? 'skip' : 'plain';
      if (choice === 'skip') { skipped++; return []; }
      const base = { date: r.date, description: r.description, amount: r.amount };
      if (choice.startsWith('a')) return [{ ...base, transfer_account_id: Number(choice.slice(1)) }];
      if (choice.startsWith('c')) return [{ ...base, pay_card_id: Number(choice.slice(1)) }];
      return [base];
    });
    const res = await action<{ imported: number; duplicates: number; ignored: number }>('POST', '/import', { account_id: isCard ? null : targetId, card_id: isCard ? targetId : null, rows: out });
    const acc = data?.accounts.find((a) => a.id === targetId);
    if (!isCard && form.setOpening && acc && form.parsed?.openingBalance != null)
      await action('PUT', `/accounts/${acc.id}`, { ...acc, initial_balance: form.parsed.openingBalance });
    toast('Importação concluída');
    set('result', { ...res, ignored: res.ignored + skipped });
  });
  return (
    <Modal open={open} onClose={onClose} title="Importar extrato ou fatura" subtitle="O arquivo é lido apenas neste computador."
      footer={form.result ? <Button variant="primary" onClick={onClose}>Concluir</Button> : <>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        {form.invoice
          ? <Button variant="primary" loading={saving} onClick={run}>Importar {form.invoice.items.filter((i) => !i.credit).length} compras</Button>
          : <Button variant="primary" loading={saving} onClick={run} disabled={!rows.length}>Importar {rows.length || ''} lançamentos</Button>}
      </>}>
      <div className="space-y-4">
        <Field label="Destino" hint={form.target.startsWith('c') ? 'Cartão: aceita a fatura em PDF (Inter direto; outros bancos com a IA) ou CSV (valores positivos viram compras; negativos são ignorados).' : 'Conta: valores negativos são saídas e positivos são entradas.'}>
          <Select value={form.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.value, parsed: null, invoice: null, result: null, aiPdf: '' }))}>
            <optgroup label="Contas">{data?.accounts.map((a) => <option key={a.id} value={`a${a.id}`}>{a.name} · {a.institution}</option>)}</optgroup>
            <optgroup label="Cartões">{data?.cards.map((c) => <option key={c.id} value={`c${c.id}`}>{c.issuer} {c.name}</option>)}</optgroup>
          </Select>
        </Field>
        <Field label="Arquivo (CSV ou fatura PDF)" hint="CSV com colunas de data, descrição e valor, ou a fatura do cartão em PDF.">
          <Input key={form.target} type="file" accept=".csv,text/csv,.pdf,application/pdf" onChange={(e) => onFile(e.target.files?.[0])} className="py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-surface file:px-3 file:py-1 file:text-xs file:text-fg" />
        </Field>
        {form.parsed && !form.result && (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-sm">
              <p><strong>{rows.length}</strong> lançamentos encontrados{form.parsed.errors.length ? <>, <span className="text-warn">{form.parsed.errors.length} linhas ilegíveis</span></> : ''}.</p>
              <p className="mt-1 text-xs text-muted">Lançamentos iguais a outros já cadastrados (mesmo valor, conta e data próxima) serão ignorados para evitar duplicidade.</p>
            </div>
            {investRows.length > 0 && (
              <Field label={`Aplicações e resgates (${investRows.length})`} hint="Dinheiro movido entre a conta e o investimento não é receita nem despesa. O ideal é lançar como transferência para uma conta do tipo Investimentos.">
                <Select value={form.invest} onChange={(e) => set('invest', e.target.value)}>
                  {otherAccounts.map((a) => <option key={a.id} value={`a${a.id}`}>Transferência com {a.name}{a.institution ? ` · ${a.institution}` : ''}</option>)}
                  <option value="skip">Não importar</option>
                  <option value="plain">Importar como receita/despesa (não recomendado)</option>
                </Select>
              </Field>
            )}
            {payGroups.map((g) => {
              const group = rows.filter((r) => r.group === g);
              return (
                <Field key={g} label={`Pagamentos de fatura: “${group[0].description.split(' — ').pop()}” (${group.length})`}
                  hint="Pagamento de fatura não é despesa nova: as compras já contam no cartão. Escolha o cartão para quitar as faturas dele.">
                  <Select value={form.payments[g] ?? 'skip'} onChange={(e) => set('payments', { ...form.payments, [g]: e.target.value })}>
                    {data?.cards.map((c) => <option key={c.id} value={`c${c.id}`}>Pagar fatura do {c.issuer} {c.name}</option>)}
                    <option value="skip">Não importar</option>
                    <option value="plain">Importar como despesa (não recomendado)</option>
                  </Select>
                </Field>
              );
            })}
            {!isCard && form.parsed.openingBalance !== null && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
                <span className="text-sm">Usar <Money value={form.parsed.openingBalance} className="font-medium" /> como saldo inicial da conta
                  <span className="block text-xs text-muted">Saldo antes do primeiro lançamento do extrato. Assim o saldo final bate com o banco (<Money value={form.parsed.closingBalance ?? 0} />).</span>
                </span>
                <Toggle checked={form.setOpening} onChange={(v) => set('setOpening', v)} label="Definir saldo inicial" />
              </div>
            )}
            {(investRows.length > 0 || payGroups.length > 0) && !otherAccounts.some((a) => a.type === 'investment') && (
              <p className="text-xs text-muted">Dica: crie antes uma conta “Investimentos” (Contas → Nova conta, tipo Investimentos) e cadastre os cartões que você paga por esta conta.</p>
            )}
          </div>
        )}
        {form.result && (
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-accent-soft p-3"><p className="text-xl font-semibold text-accent">{form.result.imported}</p><p className="text-xs text-muted">importados</p></div>
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xl font-semibold">{form.result.duplicates}</p><p className="text-xs text-muted">duplicados ignorados</p></div>
            <div className="rounded-xl bg-surface-2 p-3"><p className="text-xl font-semibold">{form.result.ignored}</p><p className="text-xs text-muted">não aplicáveis</p></div>
          </div>
        )}
        {form.aiPdf && !form.invoice && (
          <div className="rounded-xl border border-line bg-surface-2/60 p-3 text-sm">
            <p className="font-medium">Ainda não reconheço faturas deste banco.</p>
            {aiReady ? <>
              <p className="mt-1 text-xs text-muted">Posso ler com o assistente de IA. O texto da fatura (compras, valores, datas e o que mais estiver no PDF, como nome e endereço) vai para a OpenRouter e para a empresa do modelo. Números longos, como cartão e código de barras, e CPF são apagados antes. Confira as compras antes de importar.</p>
              <Button className="mt-2" variant="primary" loading={form.aiLoading} onClick={readWithAi}>Ler com a IA</Button>
            </> : (
              <p className="mt-1 text-xs text-muted">Dá para ler com o assistente de IA: cadastre sua chave da OpenRouter em <Link to="/configuracoes#assistente" className="text-accent underline">Configurações → Conexões</Link> (tem opção gratuita) e escolha o arquivo de novo. Ou importe um CSV da fatura.</p>
            )}
          </div>
        )}
        {form.invoice && !form.result && <InvoicePreview invoice={form.invoice} updateCard={form.updateCard} onUpdateCard={(v) => set('updateCard', v)}
          card={data?.cards.find((c) => c.id === targetId)} />}
        {form.result && form.result.imported > 0 && <p className="text-xs text-muted">Os importados entram na categoria <Badge>Outros</Badge>. Edite para recategorizar.</p>}
        <FormError error={error} />
      </div>
    </Modal>
  );
}
