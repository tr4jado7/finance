import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ArrowLeftRight, Download, ScrollText } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { Button, Card, EmptyState, ErrorState, Money, PageHeader, PageSkeleton, Badge } from '../components/ui.tsx';
import { TxIcon } from '../components/TxRow.tsx';
import { useTxModal } from '../components/TransactionModal.tsx';
import { accountEffects } from '../../shared/finance.ts';
import { ACCOUNT_TYPES, TX_TYPES, csvMoney, downloadFile, fmtDate, toCSV } from '../lib/format.ts';

export default function AccountStatement() {
  const { id } = useParams();
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const openTx = useTxModal();
  const accountId = Number(id);

  const lines = useMemo(() => {
    if (!data) return [];
    const acc = data.accounts.find((a) => a.id === accountId);
    if (!acc) return [];
    const moves = data.transactions
      .map((t) => ({ t, delta: accountEffects(t).filter(([aid]) => aid === accountId).reduce((s, [, v]) => s + v, 0) }))
      .filter((m) => m.delta !== 0)
      .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.t.id - b.t.id);
    let bal = acc.initial_balance;
    return moves.map((m) => ({ ...m, balance: (bal += m.delta) })).reverse();
  }, [data, accountId]);

  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;
  const acc = data.accounts.find((a) => a.id === accountId);
  if (!acc) return <Card><EmptyState icon={ScrollText} title="Conta não encontrada" action={<Link to="/contas"><Button>Voltar</Button></Link>} /></Card>;

  const exportCSV = () => downloadFile(`extrato-${acc.name}.csv`, toCSV([
    ['Data', 'Descrição', 'Tipo', 'Valor', 'Saldo'],
    ...lines.map((l) => [fmtDate(l.t.date), l.t.description, TX_TYPES[l.t.type], csvMoney(l.delta), csvMoney(l.balance)]),
  ]));

  return (
    <div>
      <Link to="/contas" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" />Contas</Link>
      <PageHeader title={`${acc.name}${acc.institution ? ' · ' + acc.institution : ''}`}
        subtitle={<>{ACCOUNT_TYPES[acc.type]} · Saldo atual <Money value={ledger.balances.get(acc.id) ?? 0} className="font-medium text-fg" /> · Saldo inicial <Money value={acc.initial_balance} /></>}
        actions={<>
          <Button icon={Download} onClick={exportCSV} disabled={!lines.length}>Exportar</Button>
          <Button variant="primary" icon={ArrowLeftRight} onClick={() => openTx({ type: 'transfer', account_id: acc.id, description: 'Transferência entre contas' })}>Transferir</Button>
        </>} />
      <Card>
        {lines.length === 0 ? <EmptyState icon={ScrollText} title="Sem movimentações nesta conta" text="Compras no cartão de crédito não aparecem aqui — só o pagamento da fatura." /> : (
          <div className="divide-y divide-line py-1">
            {lines.map(({ t, delta, balance }) => (
              <button key={t.id} onClick={() => openTx(t)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-2/50">
                <TxIcon t={t} ledger={ledger} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={t.description}>{ledger.nameOf(t)}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">{fmtDate(t.date)} · {TX_TYPES[t.type]}{t.date > ledger.today && <Badge tone="warn">Agendada</Badge>}</p>
                </div>
                <div className="text-right">
                  <Money value={delta} signed tone={delta > 0 ? 'income' : undefined} className="block text-sm font-semibold" />
                  <span className="text-xs text-muted">Saldo <Money value={balance} /></span>
                </div>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
