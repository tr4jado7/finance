import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Link2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, useAction } from '../lib/api.ts';
import { useLedger } from '../lib/ledger.ts';
import { fmtDate, money } from '../lib/format.ts';
import { Badge, Button, Field, IconButton, Input, Select, Toggle, confirm, toast, cn } from './ui.tsx';

interface PAcc {
  id: string; item_id: string; name: string; type: 'BANK' | 'CREDIT'; subtype: string | null; number: string | null; balance: number | null; credit_limit: number | null;
  local_account_id: number | null; local_card_id: number | null; invest_account_id: number | null; pay_card_id: number | null; start_date: string | null; last_sync_at: string | null; updated_at: string;
}
interface Conn { id: number; institution: string; consent_id: string; status: string; consent_expires_at: string | null; last_sync_at: string | null; last_error: string | null }
interface AccReport { name: string; local: string; imported: number; duplicates: number; refunds: number; ignored: Record<string, number>; balanceApp?: number; balanceBank?: number; error?: string }
interface State {
  configured: boolean; client_id: string; auto: boolean; last_run: string | null;
  last_report: { at: string; items: { institution: string; status: string; error: string | null }[]; accounts: AccReport[] } | null;
  items: Conn[]; accounts: PAcc[];
}
const STATUS: Record<string, [string, 'accent' | 'warn' | 'danger' | 'muted']> = {
  active: ['Ativa', 'accent'], pending: ['Aguardando', 'warn'], expired: ['Autorização expirada', 'danger'], error: ['Erro', 'danger'], revoked: ['Revogada', 'muted'],
};
const LINK = 'inline-flex items-center gap-1 text-accent hover:underline';

export function PluggySettings() {
  const q = useQuery({ queryKey: ['pluggy'], queryFn: () => api<State>('GET', '/pluggy') });
  const action = useAction();
  const [cred, setCred] = useState({ id: '', secret: '' });
  const [itemId, setItemId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const s = q.data;
  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok); } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(null); }
  };
  if (!s) return <p className="text-sm text-muted">{q.error ? (q.error as Error).message : 'Carregando…'}</p>;

  const sync = () => run('sync', async () => {
    const r = await action<NonNullable<State['last_report']>>('POST', '/pluggy/sync');
    const n = r.accounts.reduce((t, a) => t + a.imported + a.refunds, 0);
    const err = r.items.find((i) => i.error)?.error ?? r.accounts.find((a) => a.error)?.error;
    if (!err && !r.accounts.length) return toast('Nenhuma conta escolhida para importar: defina “Importar para” em cada conta e salve.', 'error');
    toast(err ? `Sincronizado com avisos: ${err}` : `${n} lançamento(s) novo(s)`, err ? 'error' : 'success');
  });

  return (
    <div className="space-y-5 text-sm">
      <ol className="list-decimal space-y-1 rounded-xl bg-surface-2/60 py-3 pl-8 pr-4 text-xs text-muted">
        <li>Conecte seus bancos no <a className={LINK} href="https://meu.pluggy.ai" target="_blank" rel="noreferrer">Meu Pluggy<ExternalLink className="size-3" /></a> (a autorização do banco acontece lá).</li>
        <li>No <a className={LINK} href="https://dashboard.pluggy.ai" target="_blank" rel="noreferrer">Dashboard da Pluggy<ExternalLink className="size-3" /></a>, com a mesma conta: Applications → sua aplicação → Demo → Connect Account → escolha <b>MeuPluggy</b> (não o banco).</li>
        <li>Copie o <b>Client ID</b> e o <b>Client Secret</b> da aplicação e o <b>ID de cada item</b> conectado (um por banco). <a className={LINK} href="https://meu.pluggy.ai/api-guide" target="_blank" rel="noreferrer">Guia oficial<ExternalLink className="size-3" /></a></li>
      </ol>

      <div>
        <p className="mb-2 font-medium">Credenciais da aplicação</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input placeholder={s.client_id || 'Client ID'} value={cred.id} onChange={(e) => setCred({ ...cred, id: e.target.value })} autoComplete="off" aria-label="Client ID" />
          <Input type="password" placeholder={s.configured ? '•••••••• (salvo)' : 'Client Secret'} value={cred.secret} onChange={(e) => setCred({ ...cred, secret: e.target.value })} autoComplete="new-password" aria-label="Client Secret" />
          <Button loading={busy === 'cred'} onClick={() => run('cred', async () => {
            const r = await action<State & { discovered: number | null }>('PUT', '/pluggy/credentials', { client_id: cred.id.trim() || s.client_id, ...(cred.secret.trim() ? { client_secret: cred.secret.trim() } : {}) });
            setCred({ id: '', secret: '' });
            toast(r.discovered ? `Credenciais válidas. ${r.discovered} conexão(ões) encontrada(s): escolha abaixo para onde importar cada conta.`
              : r.items.length ? 'Credenciais válidas e salvas.' : 'Credenciais válidas. Próximo passo: cole o ID do item (veja abaixo).');
          })}>Salvar</Button>
        </div>
        <p className="mt-1.5 text-xs text-muted">{s.configured ? <>Configurado · Client ID {s.client_id}. </> : null}
          O segredo fica só neste computador (fora do backup) e é enviado apenas à api.pluggy.ai para obter a chave de acesso. O app nunca pede senha de banco.
          {s.configured && <button className="ml-1 text-danger hover:underline" onClick={async () => {
            if (await confirm({ title: 'Remover credenciais?', message: 'A sincronização para. Os lançamentos já importados continuam no app.', confirmLabel: 'Remover', danger: true }))
              run('cred', () => action('DELETE', '/pluggy/credentials'), 'Credenciais removidas');
          }}>Remover</button>}</p>
      </div>

      {s.configured && <>
        <div>
          <p className="mb-2 font-medium">Conexões (itens)</p>
          <div className="flex gap-2">
            <Input placeholder="ID do item, ex.: 3fa85f64-5717-4562-b3fc-2c963f66afa6" value={itemId} onChange={(e) => setItemId(e.target.value)} className="font-mono text-xs" aria-label="ID do item" />
            <Button icon={Plus} loading={busy === 'item'} disabled={!itemId.trim()} onClick={() => run('item', async () => { await action('POST', '/pluggy/items', { item_id: itemId.trim() }); setItemId(''); }, 'Conexão adicionada')}>Adicionar</Button>
          </div>
          {!s.items.length && (
            <div className="mt-3 rounded-xl border border-accent/40 bg-accent-soft/40 p-3 text-xs">
              <p className="font-medium text-fg">Próximo passo: adicionar a conexão do seu banco</p>
              <p className="mt-1 text-muted">As credenciais estão certas, mas a Pluggy não deixa o app listar suas conexões sozinho. Copie o ID de cada uma:</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted">
                <li>Abra o <a className={LINK} href="https://dashboard.pluggy.ai" target="_blank" rel="noreferrer">Dashboard da Pluggy<ExternalLink className="size-3" /></a> → <b>Applications</b> → sua aplicação → <b>Demo</b>.</li>
                <li>Se não houver nada em <b>Connected Items</b>, clique em <b>Connect Account</b> e escolha <b>MeuPluggy</b> (entre com a conta do Meu Pluggy).</li>
                <li>Em <b>Connected Items</b>, clique no item e copie o <b>ID</b> (formato 3fa85f64-5717-…). Cole acima e clique em Adicionar.</li>
              </ol>
              <Button size="sm" className="mt-2" icon={RefreshCw} loading={busy === 'disc'} onClick={() => run('disc', async () => {
                const r = await action<State & { discovered: number | null }>('POST', '/pluggy/discover');
                toast(r.discovered ? `${r.discovered} conexão(ões) encontrada(s)` : r.discovered === 0 ? 'Nenhuma conexão nova encontrada' : 'A Pluggy não permite listar as conexões desta conta: cole o ID do item.', r.discovered ? 'success' : 'error');
              })}>Tentar encontrar automaticamente</Button>
            </div>
          )}
        </div>

        {s.items.map((it) => {
          const [label, tone] = STATUS[it.status] ?? [it.status, 'muted'];
          const accs = s.accounts.filter((a) => a.item_id === it.consent_id);
          return (
            <div key={it.id} className="rounded-2xl border border-line">
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                <Link2 className="size-4 text-muted" /><span className="font-medium">{it.institution}</span><Badge tone={tone}>{label}</Badge>
                <span className="text-xs text-muted">{it.consent_expires_at && `autorização até ${fmtDate(it.consent_expires_at.slice(0, 10))}`}{it.last_sync_at && ` · sincronizado ${fmtDate(it.last_sync_at.slice(0, 10))} ${it.last_sync_at.slice(11, 16)}`}</span>
                <IconButton className="ml-auto" icon={Trash2} label="Remover conexão" onClick={async () => {
                  if (await confirm({ title: `Remover ${it.institution}?`, message: 'O app deixa de sincronizar estas contas. Os lançamentos já importados continuam.', confirmLabel: 'Remover', danger: true }))
                    run('del', () => action('DELETE', `/pluggy/items/${it.consent_id}`), 'Conexão removida');
                }} />
              </div>
              {it.last_error && <p className="border-b border-line bg-danger-soft px-4 py-2 text-xs text-danger">{it.last_error}</p>}
              {accs.length > 0 && !accs.some((a) => a.local_account_id || a.local_card_id) && (
                <p className="border-b border-line bg-accent-soft/40 px-4 py-2 text-xs">Próximo passo: em cada conta abaixo, escolha <b>para onde importar</b>, clique em Salvar e depois em <b>Sincronizar agora</b>.</p>
              )}
              <div className="divide-y divide-line">{accs.map((a) => <AccountRow key={`${a.id}-${a.updated_at}`} a={a} />)}
                {!accs.length && <p className="px-4 py-3 text-xs text-muted">Nenhuma conta devolvida para este item.</p>}</div>
            </div>
          );
        })}

        {s.items.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={RefreshCw} loading={busy === 'sync'} onClick={sync}>Sincronizar agora</Button>
            <label className="flex items-center gap-2 text-xs text-muted"><Toggle checked={s.auto} onChange={(v) => run('auto', () => action('PUT', '/pluggy/auto', { auto: v }))} label="Sincronizar ao abrir" />Sincronizar ao abrir o app (1× por dia)</label>
            <span className="text-xs text-muted">O Meu Pluggy atualiza os bancos a cada 24 h; dados mais novos que isso ainda não aparecem.</span>
          </div>
        )}
        {s.last_report && <Report r={s.last_report} />}
      </>}
    </div>
  );
}

function AccountRow({ a }: { a: PAcc }) {
  const { data } = useLedger();
  const action = useAction();
  const bank = a.type === 'BANK';
  const current = bank ? a.local_account_id : a.local_card_id;
  const [form, setForm] = useState({ target: current ? String(current) : 'none', invest: String(a.invest_account_id ?? ''), pay: String(a.pay_card_id ?? ''), start: a.start_date ?? '' });
  const [saving, setSaving] = useState(false);
  const dirty = form.target !== (current ? String(current) : 'none') || form.invest !== String(a.invest_account_id ?? '') || form.pay !== String(a.pay_card_id ?? '') || form.start !== (a.start_date ?? '');
  const save = async () => {
    setSaving(true);
    try {
      await action('PUT', `/pluggy/accounts/${a.id}`, {
        target: form.target === 'none' || form.target === 'new' ? form.target : Number(form.target),
        invest_account_id: form.invest ? Number(form.invest) : null, pay_card_id: form.pay ? Number(form.pay) : null,
        start_date: form.target === 'none' ? null : form.start || null,
      }, form.target === 'new' ? (bank ? 'Conta criada; o saldo é ajustado ao do banco na 1ª sincronização' : 'Cartão criado: confira os dias de fechamento e vencimento em Cartões') : 'Salvo');
    } catch (e) { toast((e as Error).message, 'error'); } finally { setSaving(false); }
  };
  const accounts = data?.accounts ?? [], cards = data?.cards ?? [];
  return (
    <div className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-medium">{a.name}</span>
        <span className="text-xs text-muted">{bank ? (a.subtype === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Conta') : 'Cartão de crédito'}{a.number && ` · ${a.number}`}</span>
        {a.balance != null && <span className="ml-auto text-xs text-muted">{bank ? 'Saldo no banco' : 'Fatura atual'} <span className="num text-fg">{money(a.balance)}</span></span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={bank ? 'Importar para a conta' : 'Importar para o cartão'}>
          <Select value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
            <option value="none">Não importar</option>
            <option value="new">{bank ? 'Criar nova conta' : 'Criar novo cartão'}</option>
            {(bank ? accounts : cards).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select></Field>
        {form.target !== 'none' && <Field label="Importar a partir de" hint="Vazio = dia seguinte ao último lançamento existente"><Input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>}
        {bank && form.target !== 'none' && <>
          <Field label="Pagamentos de fatura" hint="Cartão que esses pagamentos quitam"><Select value={form.pay} onChange={(e) => setForm({ ...form, pay: e.target.value })}>
            <option value="">{form.target === 'new' ? 'Automático' : 'Não importar'}</option>{cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Aplicações e resgates" hint="Conta para onde vão como transferência"><Select value={form.invest} onChange={(e) => setForm({ ...form, invest: e.target.value })}>
            <option value="">Não importar</option>{accounts.filter((x) => String(x.id) !== form.target).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        </>}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">{a.last_sync_at ? `Última sincronização ${fmtDate(a.last_sync_at.slice(0, 10))}` : current ? 'Ainda não sincronizada' : ''}</span>
        {dirty && <Button size="sm" variant="primary" loading={saving} onClick={save}>Salvar</Button>}
      </div>
    </div>
  );
}

function Report({ r }: { r: NonNullable<State['last_report']> }) {
  return (
    <div className="rounded-xl border border-line p-3 text-xs">
      <p className="mb-2 text-muted">Última sincronização: {new Date(r.at).toLocaleString('pt-BR')}</p>
      {r.items.filter((i) => i.error).map((i, k) => <p key={k} className="mb-1 text-danger">{i.institution}: {i.error}</p>)}
      <div className="space-y-2">{r.accounts.map((a, k) => {
        const diff = a.balanceApp != null && a.balanceBank != null ? a.balanceApp - a.balanceBank : null;
        return (
          <div key={k}>
            <p><span className="font-medium">{a.name}</span> → {a.local || '—'}: {a.imported} novo(s){a.refunds ? `, ${a.refunds} estorno(s)` : ''}, {a.duplicates} já existente(s)</p>
            {a.error && <p className="text-danger">{a.error}</p>}
            {Object.entries(a.ignored).map(([why, n]) => <p key={why} className="text-muted">· {n} não importado(s): {why}</p>)}
            {diff != null && <p className={cn(diff ? 'text-warn' : 'text-muted')}>Saldo no app {money(a.balanceApp!)} · no banco {money(a.balanceBank!)}{diff ? ` (diferença ${money(diff)})` : ' ✓'}</p>}
          </div>
        );
      })}</div>
    </div>
  );
}
