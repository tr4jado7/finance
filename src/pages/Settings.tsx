import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Bell, Bot, Database, Download, KeyRound, Landmark, Link2, Lock, Moon, Palette, Pencil, Plus, Power, RotateCcw, Sparkles, Sun, Tags, Trash2, Upload, CreditCard } from 'lucide-react';
import { useLedger } from '../lib/ledger.ts';
import { api, useAction } from '../lib/api.ts';
import { Badge, Button, Card, ColorPicker, ErrorState, Field, FormError, IconButton, Input, Modal, Money, MoneyInput, PageHeader, PageSkeleton, Segmented, Select, TabNav, Toggle, confirm, toast, useForm } from '../components/ui.tsx';
import { CategoryIcon, IconPicker } from '../components/icons.tsx';
import { PluggySettings } from '../components/PluggySettings.tsx';
import { AssistantSettings } from '../components/Assistant.tsx';
import { ACCOUNT_TYPES, centsToInput, csvMoney, downloadFile, fmtDate, toCSV } from '../lib/format.ts';
import { parseMoney, type Category } from '../../shared/finance.ts';
import { version } from '../../package.json';

function Section({ id, icon: Icon, title, desc, children }: { id?: string; icon: typeof Bell; title: string; desc?: string; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-24 p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-9 items-center justify-center rounded-xl bg-surface-2 text-muted"><Icon className="size-4" /></span>
        <div><h2 className="text-sm font-semibold">{title}</h2>{desc && <p className="mt-0.5 text-xs text-muted">{desc}</p>}</div>
      </div>
      {children}
    </Card>
  );
}
const PAGES = [
  { key: 'geral', label: 'Geral' },
  { key: 'categorias', label: 'Categorias' },
  { key: 'conexoes', label: 'Conexões' },
  { key: 'dados', label: 'Backup e dados' },
  { key: 'seguranca', label: 'Segurança e sistema' },
] as const;
type PageKey = (typeof PAGES)[number]['key'];
const SECTION_PAGE: Record<string, PageKey> = { backup: 'dados', resetar: 'dados', assistente: 'conexoes' };
const pageOf = (hash: string): PageKey => {
  const h = hash.slice(1);
  return PAGES.some((p) => p.key === h) ? (h as PageKey) : SECTION_PAGE[h] ?? 'geral';
};

const Line = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
    <div><p className="text-sm">{label}</p>{hint && <p className="text-xs text-muted">{hint}</p>}</div>
    {children}
  </div>
);

export default function Settings() {
  const { data, ledger, isLoading, error, refetch } = useLedger();
  const action = useAction();
  const { hash } = useLocation();
  const page = pageOf(hash);
  const [catEdit, setCatEdit] = useState<Partial<Category> | null>(null);
  const [catKind, setCatKind] = useState<'expense' | 'income'>('expense');
  const [restoring, setRestoring] = useState(false);
  const [stopped, setStopped] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const auth = useQuery({ queryKey: ['auth'], queryFn: () => api<{ required: boolean }>('GET', '/auth/status') });
  const [pwOpen, setPwOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetText, setResetText] = useState('');
  const [resetting, setResetting] = useState(false);

  const scrolledTo = useRef('');
  useEffect(() => {
    if (!hash || !data || scrolledTo.current === hash) return;
    scrolledTo.current = hash;
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [hash, data]);
  if (stopped) return <Card className="mx-auto mt-16 max-w-md p-8 text-center"><Power className="mx-auto mb-3 size-6 text-muted" /><p className="font-medium">Aplicativo encerrado com segurança.</p><p className="mt-1 text-sm text-muted">Pode fechar esta aba. Para abrir de novo, use o atalho start.bat.</p></Card>;
  if (isLoading) return <PageSkeleton />;
  if (error || !data || !ledger) return <ErrorState error={error} onRetry={refetch} />;
  const s = data.settings;
  const setPref = (k: string, v: string) => action('PUT', '/settings', { [k]: v });

  const exportBackup = async () => {
    try {
      const r = await fetch('/api/backup');
      if (!r.ok) throw new Error('Falha ao gerar backup');
      const b = await r.blob();
      downloadFile(`backup-financeiro-${new Date().toISOString().slice(0, 10)}.json`, b);
      toast('Backup exportado');
      refetch();
    } catch (e) { toast((e as Error).message, 'error'); }
  };
  const restore = async (file?: File) => {
    if (!file) return;
    let body: unknown;
    try { body = JSON.parse(await file.text()); } catch { toast('Arquivo inválido: não é um backup JSON', 'error'); return; }
    const b = body as { exported_at?: string; tables?: { transactions?: unknown[] } };
    const ok = await confirm({
      title: 'Restaurar backup?', danger: true, confirmLabel: 'Substituir meus dados',
      message: `Todos os dados atuais serão SUBSTITUÍDOS pelo backup de ${b.exported_at ? fmtDate(b.exported_at.slice(0, 10)) : 'data desconhecida'} (${b.tables?.transactions?.length ?? 0} transações). Uma cópia de segurança dos dados atuais é salva automaticamente na pasta data/backups.`,
    });
    if (fileRef.current) fileRef.current.value = '';
    if (!ok) return;
    setRestoring(true);
    try { await action('POST', '/restore', body, 'Backup restaurado'); } catch (e) { toast((e as Error).message, 'error'); } finally { setRestoring(false); }
  };
  const exportAccounts = () => downloadFile('contas.csv', toCSV([['Instituição', 'Conta', 'Tipo', 'Moeda', 'Saldo inicial', 'Saldo atual'],
    ...data.accounts.map((a) => [a.institution, a.name, ACCOUNT_TYPES[a.type], a.currency, csvMoney(a.initial_balance), csvMoney(ledger.balances.get(a.id) ?? 0)])]));
  const exportCards = () => downloadFile('cartoes.csv', toCSV([['Emissor', 'Cartão', 'Bandeira', 'Final', 'Limite', 'Disponível', 'Fechamento', 'Vencimento', 'Fatura atual'],
    ...ledger.cards.map((c) => [c.card.issuer, c.card.name, c.card.brand, c.card.last4, csvMoney(c.card.credit_limit), csvMoney(c.available), c.card.closing_day, c.card.due_day, csvMoney(c.current.total)])]));
  const exportAllTx = () => downloadFile('todas-transacoes.csv', toCSV([['Data', 'Nome', 'Descrição original', 'Tipo', 'Categoria', 'Conta', 'Cartão', 'Parcelas', 'Valor', 'Observações'],
    ...data.transactions.map((t) => [fmtDate(t.date), ledger.nameOf(t), t.description, t.type, t.category_id ? ledger.catById.get(t.category_id)?.name : '', t.account_id ? ledger.accById.get(t.account_id)?.name : '', t.card_id ? ledger.cardById.get(t.card_id)?.name : '', t.installments, csvMoney(t.amount), t.notes])]));

  const clearDemo = async () => {
    if (!await confirm({ title: 'Limpar dados de demonstração?', danger: true, confirmLabel: 'Limpar dados de exemplo',
      message: 'Remove as transações, metas, recorrências e orçamentos de exemplo, além das contas e cartões fictícios sem lançamentos seus. Suas categorias e configurações são mantidas.' })) return;
    try { await action('POST', '/demo/clear', undefined, 'Dados de demonstração removidos'); } catch (e) { toast((e as Error).message, 'error'); }
  };
  const reset = async () => {
    setResetting(true);
    try {
      const r = await action<{ removed: Record<string, number> }>('POST', '/reset', { confirm: 'RESETAR' });
      setResetOpen(false);
      toast(`Dados apagados (${r.removed.transactions ?? 0} transações). Categorias mantidas.`);
    } catch (e) { toast((e as Error).message, 'error'); } finally { setResetting(false); }
  };
  const shutdown = async () => {
    if (!await confirm({ title: 'Encerrar o aplicativo?', message: 'O servidor local será desligado com segurança. Seus dados ficam salvos.', confirmLabel: 'Encerrar' })) return;
    await api('POST', '/shutdown').catch(() => {});
    setStopped(true);
  };
  const removeCategory = async (c: Category) => {
    if (await confirm({ title: 'Excluir categoria?', message: `"${c.name}" será excluída. As transações dela ficam "Sem categoria".`, confirmLabel: 'Excluir', danger: true }))
      await action('DELETE', `/categories/${c.id}`, undefined, 'Categoria excluída').catch((e) => toast(e.message, 'error'));
  };
  const lastBackup = s.last_backup_at;
  const backupOld = !lastBackup || (Date.now() - new Date(lastBackup).getTime()) / 864e5 > 7;
  const monthTotals = ledger.monthSummary;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title="Configurações" />
      <TabNav label="Páginas das configurações" replace items={PAGES.map((p) => ({ to: { hash: p.key }, label: p.label, active: page === p.key }))}>

      {page === 'geral' && <>
      <Section icon={Palette} title="Aparência e exibição">
        <div className="divide-y divide-line">
          <Line label="Tema"><Segmented className="w-56" value={s.theme === 'light' ? 'light' : 'dark'} onChange={(v) => setPref('theme', v)} options={[{ value: 'dark', label: 'Escuro', icon: Moon }, { value: 'light', label: 'Claro', icon: Sun }]} /></Line>
          <Line label="Formato de data">
            <Select className="w-44" value={s.date_format} onChange={(e) => setPref('date_format', e.target.value)}>
              <option value="dd/MM/yyyy">31/12/2026</option><option value="yyyy-MM-dd">2026-12-31</option>
            </Select>
          </Line>
          <Line label="Moeda padrão" hint="Todos os valores são exibidos em Real brasileiro."><Badge>BRL · R$</Badge></Line>
          <Line label="Ocultar valores" hint="Desfoca os valores na tela; passe o mouse para ver."><Toggle checked={s.hide_values === '1'} onChange={(v) => setPref('hide_values', v ? '1' : '0')} label="Ocultar valores" /></Line>
        </div>
      </Section>

      <Section icon={Bell} title="Notificações" desc="Alertas discretos no sino do topo e no dashboard.">
        <div className="divide-y divide-line">
          <Line label="Orçamentos" hint="Avisos em 70%, 90% e 100% do limite"><Toggle checked={s.notify_budget !== '0'} onChange={(v) => setPref('notify_budget', v ? '1' : '0')} label="Alertas de orçamento" /></Line>
          <Line label="Faturas e limites" hint="Vencimento em até 7 dias, faturas vencidas e limite acima de 90%"><Toggle checked={s.notify_invoices !== '0'} onChange={(v) => setPref('notify_invoices', v ? '1' : '0')} label="Alertas de fatura" /></Line>
          <Line label="Lembrete de backup" hint="Quando o último backup tiver mais de 7 dias"><Toggle checked={s.notify_backup !== '0'} onChange={(v) => setPref('notify_backup', v ? '1' : '0')} label="Lembrete de backup" /></Line>
        </div>
      </Section>

      <Section icon={Landmark} title="Contas e cartões">
        <div className="flex flex-wrap gap-2">
          <Link to="/contas"><Button icon={Landmark}>Gerenciar contas ({data.accounts.length})</Button></Link>
          <Link to="/cartoes"><Button icon={CreditCard}>Gerenciar cartões ({data.cards.length})</Button></Link>
        </div>
      </Section>
      </>}

      {page === 'categorias' && <Section id="categorias" icon={Tags} title="Categorias" desc="Usadas em transações, filtros, gráficos e orçamentos.">
        <div className="mb-3 flex items-center gap-2">
          <Segmented className="w-56" value={catKind} onChange={setCatKind} options={[{ value: 'expense', label: 'Despesas' }, { value: 'income', label: 'Receitas' }]} />
          <Button size="md" icon={Plus} className="ml-auto" onClick={() => setCatEdit({ kind: catKind })}>Nova</Button>
        </div>
        <div className="grid gap-1 sm:grid-cols-2">
          {data.categories.filter((c) => c.kind === catKind).map((c) => {
            const total = (catKind === 'expense' ? monthTotals.byCategory : monthTotals.incomeByCategory).get(c.id) ?? 0;
            return (
              <div key={c.id} className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2/60">
                <CategoryIcon category={c} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{c.name}</p>
                  <p className="text-xs text-muted">Este mês <Money value={total} />{c.monthly_limit ? <> · limite <Money value={c.monthly_limit} /></> : ''}</p>
                </div>
                <IconButton icon={Pencil} label="Editar categoria" onClick={() => setCatEdit(c)} />
                <IconButton icon={Trash2} label="Excluir categoria" className="hover:text-danger" onClick={() => removeCategory(c)} />
              </div>
            );
          })}
        </div>
      </Section>}

      {page === 'dados' && <>
      <Section id="backup" icon={Database} title="Backup e restauração" desc="O backup inclui contas, transações, cartões, faturas, parcelas, categorias, metas, orçamentos e recorrências.">
        <div className={`mb-4 rounded-xl px-4 py-3 text-sm ${backupOld ? 'bg-warn/10 text-warn' : 'bg-accent-soft text-accent'}`}>
          {lastBackup ? `Último backup: ${fmtDate(lastBackup.slice(0, 10))}` : 'Você ainda não fez nenhum backup.'}{backupOld && ' Recomendamos exportar um backup agora.'}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={Download} onClick={exportBackup}>Exportar backup completo</Button>
          <Button icon={Upload} loading={restoring} onClick={() => fileRef.current?.click()}>Restaurar backup</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />
        </div>
        <p className="mt-3 text-xs text-muted">Dica: para escolher a pasta onde salvar, ative no navegador a opção “Perguntar onde salvar cada arquivo”. Guarde cópias em um pendrive ou outro disco.</p>
        <div className="mt-5 border-t border-line pt-4">
          <p className="mb-2 text-xs font-medium text-muted">Exportar planilhas (CSV)</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Download} onClick={exportAllTx}>Transações</Button>
            <Button size="sm" icon={Download} onClick={exportAccounts}>Contas</Button>
            <Button size="sm" icon={Download} onClick={exportCards}>Cartões</Button>
            <Link to="/relatorios"><Button size="sm" icon={Download}>Relatórios</Button></Link>
          </div>
        </div>
      </Section>

      <Section id="dados" icon={Sparkles} title="Dados de demonstração">
        {s.demo_active === '1' ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">O app está com dados fictícios para você explorar. Quando quiser usar com seus dados reais, limpe-os aqui.</p>
            <Button variant="danger" icon={Trash2} onClick={clearDemo}>Limpar dados de demonstração</Button>
          </div>
        ) : <p className="text-sm text-muted">Nenhum dado de demonstração ativo. Tudo aqui é seu.</p>}
      </Section>

      <Section id="resetar" icon={RotateCcw} title="Resetar todos os dados" desc="Começa do zero mantendo suas categorias.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">Apaga contas, cartões, transações, faturas, metas, recorrências, investimentos, Imposto de Renda e conexões bancárias.</p>
          <Button variant="danger" icon={RotateCcw} onClick={() => { setResetText(''); setResetOpen(true); }}>Resetar dados</Button>
        </div>
      </Section>
      </>}
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} size="sm" title="Resetar todos os dados?"
        footer={<><Button variant="ghost" onClick={() => setResetOpen(false)}>Cancelar</Button>
          <Button variant="danger" loading={resetting} disabled={resetText.trim().toUpperCase() !== 'RESETAR'} onClick={reset}>Apagar meus dados</Button></>}>
        <div className="space-y-3 text-sm">
          <p className="text-muted">Serão <b className="text-danger">apagados definitivamente</b>:</p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted">
            <li>{data.accounts.length} conta(s) e {data.cards.length} cartão(ões)</li>
            <li>{data.transactions.length} transação(ões), parcelas e faturas importadas</li>
            <li>{data.recurring.length} recorrência(s) e {data.goals.length} meta(s)</li>
            <li>Investimentos, dados do Imposto de Renda e documentos anexados</li>
            <li>Conexões bancárias do Meu Pluggy (as credenciais continuam salvas)</li>
          </ul>
          <p className="text-muted">Ficam: <b className="text-fg">{data.categories.length} categorias</b> (com limites de orçamento), suas regras de categorização, preferências e senha.</p>
          <p className="text-xs text-muted">Antes de apagar, uma cópia completa do banco é salva em data/backups (dá para voltar com ajuda dessa cópia). Se quiser um arquivo para restaurar por aqui, use “Exportar backup completo” antes.</p>
          <Field label='Digite RESETAR para confirmar'><Input value={resetText} onChange={(e) => setResetText(e.target.value)} autoComplete="off" /></Field>
        </div>
      </Modal>

      {page === 'seguranca' && <>
      <Section icon={Lock} title="Proteção por senha" desc="Opcional. Pede uma senha ao abrir o app neste computador.">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={auth.data?.required ? 'accent' : 'muted'}>{auth.data?.required ? 'Ativada' : 'Desativada'}</Badge>
          <Button size="sm" icon={KeyRound} onClick={() => setPwOpen(true)} className="ml-auto">{auth.data?.required ? 'Alterar ou remover senha' : 'Definir senha'}</Button>
          {auth.data?.required && <Button size="sm" icon={Lock} onClick={() => api('POST', '/auth/logout').then(() => window.dispatchEvent(new Event('fin:locked')))}>Bloquear agora</Button>}
        </div>
      </Section>

      <Section icon={Power} title="Sistema">
        <Line label={`Atualizações automáticas · versão ${version}`} hint="Ao abrir o app, baixa e instala a versão nova do GitHub, se houver. Não envia nenhum dado seu.">
          <Toggle checked={s.auto_update !== '0'} onChange={(v) => setPref('auto_update', v ? '1' : '0')} label="Atualizações automáticas" />
        </Line>
        <Line label="Encerrar aplicativo" hint="Desliga o servidor local com segurança. Seus dados ficam salvos em data/finance.db.">
          <Button icon={Power} onClick={shutdown}>Encerrar</Button>
        </Line>
      </Section>
      </>}

      {page === 'conexoes' && <Section id="conexoes" icon={Link2} title="Conexões bancárias (Open Finance via Meu Pluggy)"
        desc="Traz contas, cartões e transações reais pelo Meu Pluggy (uso pessoal, gratuito). Opcional: sem configurar, tudo funciona com importação de extratos e faturas.">
        <PluggySettings />
      </Section>}
      {page === 'conexoes' && <Section id="assistente" icon={Bot} title="Assistente de IA (OpenRouter)"
        desc="Opcional. Um chat no canto da tela e na página Assistente. Só lê seus dados financeiros se você permitir abaixo.">
        <AssistantSettings />
      </Section>}
      </TabNav>

      <CategoryModal cat={catEdit} onClose={() => setCatEdit(null)} />
      <PasswordModal open={pwOpen} hasPassword={!!auth.data?.required} onClose={() => { setPwOpen(false); auth.refetch(); }} />
    </div>
  );
}

function CategoryModal({ cat, onClose }: { cat: Partial<Category> | null; onClose: () => void }) {
  const action = useAction();
  const { form, set, error, saving, submit } = useForm(() => ({
    name: cat?.name ?? '', kind: cat?.kind ?? 'expense', icon: cat?.icon ?? 'tag', color: cat?.color ?? '#22c55e',
    limit: cat?.monthly_limit ? centsToInput(cat.monthly_limit) : '',
  }), cat);
  const save = () => submit(async () => {
    const limit = form.limit.trim() ? parseMoney(form.limit) : null;
    if (form.limit.trim() && !limit) throw new Error('Limite inválido');
    const body = { name: form.name, kind: form.kind, icon: form.icon, color: form.color, monthly_limit: form.kind === 'expense' ? limit : null };
    if (cat?.id) await action('PUT', `/categories/${cat.id}`, body, 'Categoria atualizada');
    else await action('POST', '/categories', body, 'Categoria criada');
    onClose();
  });
  return (
    <Modal open={!!cat} onClose={onClose} title={cat?.id ? 'Editar categoria' : 'Nova categoria'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button variant="primary" loading={saving} onClick={save}>Salvar</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome"><Input value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Tipo">
            <Select value={form.kind} onChange={(e) => set('kind', e.target.value as 'income' | 'expense')} disabled={!!cat?.id}>
              <option value="expense">Despesa</option><option value="income">Receita</option>
            </Select>
          </Field>
        </div>
        {form.kind === 'expense' && <Field label="Limite mensal (opcional)" hint="Aparece em Orçamentos."><MoneyInput value={form.limit} onChange={(v) => set('limit', v)} /></Field>}
        <Field label="Cor"><ColorPicker value={form.color} onChange={(v) => set('color', v)} /></Field>
        <Field label="Ícone"><IconPicker value={form.icon} onChange={(v) => set('icon', v)} color={form.color} /></Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function PasswordModal({ open, hasPassword, onClose }: { open: boolean; hasPassword: boolean; onClose: () => void }) {
  const { form, set, error, saving, submit } = useForm(() => ({ current: '', password: '', confirm: '' }), open);
  const save = (remove = false) => submit(async () => {
    if (!remove && form.password !== form.confirm) throw new Error('As senhas não conferem');
    await api('POST', '/auth/password', { current: form.current, password: remove ? null : form.password });
    toast(remove ? 'Senha removida' : 'Senha salva');
    onClose();
  });
  return (
    <Modal open={open} onClose={onClose} title={hasPassword ? 'Alterar senha' : 'Definir senha'} size="sm"
      subtitle="Se esquecer a senha, apague a linha password_hash em data/finance.db ou restaure um backup."
      footer={<>
        {hasPassword && <Button variant="danger" className="mr-auto" loading={saving} onClick={() => save(true)}>Remover senha</Button>}
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="primary" loading={saving} onClick={() => save()}>Salvar</Button>
      </>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-3">
        {hasPassword && <Field label="Senha atual"><Input type="password" value={form.current} onChange={(e) => set('current', e.target.value)} autoComplete="current-password" /></Field>}
        <Field label="Nova senha"><Input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirmar nova senha"><Input type="password" value={form.confirm} onChange={(e) => set('confirm', e.target.value)} autoComplete="new-password" /></Field>
        <FormError error={error} />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
