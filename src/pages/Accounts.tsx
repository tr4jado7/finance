import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeftRight, Landmark, Pencil, Plus, ScrollText, SlidersHorizontal, Trash2, Wallet } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { Badge, Button, Card, ColorPicker, EmptyState, ErrorState, Field, FormError, IconButton, Input, Modal, Money, MoneyInput, PageHeader, PageSkeleton, Select, confirm, toast, useForm } from '../components/ui.tsx';
import { useTxModal } from '../components/TransactionModal.tsx';
import { ACCOUNT_TYPES, centsToInput, fmtDate } from '../lib/format.ts';
import { parseMoney, type Account, type AccountType } from '../../shared/finance.ts';

export default function Accounts() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const openTx = useTxModal();
  const [editing, setEditing] = useState<Partial<Account> | null>(null);
  const [adjusting, setAdjusting] = useState<Account | null>(null);
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;

  const lastMove = (id: number) => data.transactions.find((t) => (t.account_id === id || t.to_account_id === id) && t.date <= ledger.today)?.date;
  const remove = async (a: Account) => {
    const txs = data.transactions.filter((t) => t.account_id === a.id || t.to_account_id === a.id);
    const transfers = txs.filter((t) => t.type === 'transfer').length;
    const payments = txs.filter((t) => t.type === 'invoice_payment').length;
    const recurring = data.recurring.filter((r) => r.account_id === a.id).length;
    const lines = [
      `A conta "${a.name}" será excluída definitivamente.`,
      txs.length ? `• ${txs.length} transação(ões) vinculada(s) também serão apagadas.` : '• Ela não tem transações.',
      transfers ? `• Inclui ${transfers} transferência(s) de/para outras contas: o saldo das outras contas muda.` : '',
      payments ? `• Inclui ${payments} pagamento(s) de fatura feitos por ela: essas faturas voltam a aparecer como não pagas.` : '',
      recurring ? `• ${recurring} recorrência(s) desta conta também serão excluídas.` : '',
      'Uma cópia do banco de dados é salva em data/backups antes de excluir.',
    ];
    if (await confirm({ title: 'Excluir conta e transações?', message: lines.filter(Boolean).join('\n'), confirmLabel: txs.length ? `Excluir conta e ${txs.length} transação(ões)` : 'Excluir conta', danger: true }))
      await action('DELETE', `/accounts/${a.id}`, undefined, 'Conta excluída').catch((e) => toast(e.message, 'error'));
  };

  return (
    <div>
      <PageHeader title="Contas" subtitle={<>Saldo total <Money value={ledger.totalBalance} className="font-medium text-fg" /></>}
        actions={<>
          {data.accounts.length >= 2 && <Button icon={ArrowLeftRight} onClick={() => openTx({ type: 'transfer', description: 'Transferência entre contas' })}>Transferir</Button>}
          <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Nova conta</Button>
        </>} />

      {data.accounts.length === 0 ? (
        <Card><EmptyState icon={Landmark} title="Nenhuma conta cadastrada" text="Adicione sua conta corrente, poupança ou dinheiro em espécie para acompanhar seus saldos." action={<Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Adicionar conta</Button>} /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.accounts.map((a) => {
            const bal = ledger.balances.get(a.id) ?? 0;
            const last = lastMove(a.id);
            return (
              <Card key={a.id} className="group flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl text-sm font-semibold" style={{ background: a.color + '22', color: a.color }}>
                    {a.type === 'cash' ? <Wallet className="size-5" /> : (a.institution || a.name).slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{a.name}</p>
                    <p className="truncate text-xs text-muted">{a.institution || '—'}</p>
                  </div>
                  <Badge>{ACCOUNT_TYPES[a.type]}</Badge>
                </div>
                <Money value={bal} tone={bal < 0 ? 'expense' : undefined} className="mt-5 block text-2xl font-semibold tracking-tight" />
                <p className="mt-1 text-xs text-muted">{a.currency} · atualizado em {fmtDate(last && last > a.updated_at.slice(0, 10) ? last : a.updated_at.slice(0, 10))}</p>
                <div className="mt-4 flex items-center gap-1 border-t border-line pt-3">
                  <Link to={`/contas/${a.id}`}><Button size="sm" variant="ghost" icon={ScrollText}>Extrato</Button></Link>
                  <Button size="sm" variant="ghost" icon={SlidersHorizontal} onClick={() => setAdjusting(a)}>Ajustar saldo</Button>
                  <div className="ml-auto flex">
                    <IconButton icon={Pencil} label="Editar" onClick={() => setEditing(a)} />
                    <IconButton icon={Trash2} label="Excluir" className="hover:text-danger" onClick={() => remove(a)} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <AccountModal account={editing} onClose={() => setEditing(null)} />
      <AdjustModal account={adjusting} current={adjusting ? ledger.balances.get(adjusting.id) ?? 0 : 0} onClose={() => setAdjusting(null)} />
    </div>
  );
}

function AccountModal({ account, onClose }: { account: Partial<Account> | null; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({
    name: account?.name ?? '', institution: account?.institution ?? '', type: (account?.type ?? 'checking') as AccountType,
    initial: account?.initial_balance != null ? centsToInput(account.initial_balance) : '', color: account?.color ?? '#22c55e',
  }), account);
  const save = () => submit(async () => {
    const initial = form.initial.trim() ? parseMoney(form.initial) : 0;
    if (initial === null) throw new Error('Saldo inicial inválido');
    const body = { name: form.name, institution: form.institution, type: form.type, initial_balance: initial, color: form.color, currency: 'BRL' };
    if (account?.id) await action('PUT', `/accounts/${account.id}`, body, 'Conta atualizada');
    else await action('POST', '/accounts', body, 'Conta criada');
    onClose();
  });
  return (
    <Modal open={!!account} onClose={onClose} title={account?.id ? 'Editar conta' : 'Nova conta'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Instituição"><Input value={form.institution} onChange={(e) => set('institution', e.target.value)} placeholder="Ex.: Itaú" /></Field>
          <Field label="Nome da conta"><Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Conta corrente" /></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo">
            <Select value={form.type} onChange={(e) => set('type', e.target.value as AccountType)}>
              {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Moeda"><Input value="BRL — Real" disabled /></Field>
        </div>
        <Field label="Saldo inicial" hint="Saldo da conta antes do primeiro lançamento registrado aqui. Pode ser negativo.">
          <MoneyInput value={form.initial} onChange={(v) => set('initial', v)} />
        </Field>
        <Field label="Cor"><ColorPicker value={form.color} onChange={(v) => set('color', v)} /></Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function AdjustModal({ account, current, onClose }: { account: Account | null; current: number; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({ value: centsToInput(current) }), account);
  const save = () => submit(async () => {
    const target = parseMoney(form.value);
    if (target === null || !account) throw new Error('Valor inválido');
    await action('PUT', `/accounts/${account.id}`, { ...account, initial_balance: account.initial_balance + (target - current) }, 'Saldo ajustado');
    onClose();
  });
  return (
    <Modal open={!!account} onClose={onClose} title="Ajustar saldo" subtitle={account ? `${account.name} · ${account.institution}` : ''} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Ajustar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label="Saldo atual correto" hint="A diferença é aplicada ao saldo inicial e não aparece como receita ou despesa.">
          <MoneyInput large value={form.value} onChange={(v) => set('value', v)} />
        </Field>
        <FormError error={error} />
      </form>
    </Modal>
  );
}
