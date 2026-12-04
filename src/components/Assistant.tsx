import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Bot, Eraser, Maximize2, MessageCircle, Send, X } from 'lucide-react';
import { Button, Field, IconButton, Input, Toggle, cn } from './ui.tsx';
import { api, useAction, useData } from '../lib/api.ts';

type Msg = { role: 'user' | 'assistant'; content: string };
const STORE = 'fin.chat';
const MAX = 40;

type ChatState = { msgs: Msg[]; busy: boolean; error: string };
const load = (): Msg[] => { try { return JSON.parse(sessionStorage.getItem(STORE) ?? '[]'); } catch { return []; } };
let chat: ChatState = { msgs: load(), busy: false, error: '' };
const subs = new Set<() => void>();
function update(p: Partial<ChatState>) {
  chat = { ...chat, ...p };
  sessionStorage.setItem(STORE, JSON.stringify(chat.msgs));
  subs.forEach((f) => f());
}
async function send(content: string): Promise<boolean> {
  if (!content.trim() || chat.busy) return false;
  const before = chat.msgs;
  const next = [...before, { role: 'user' as const, content: content.trim() }];
  update({ msgs: next, busy: true, error: '' });
  try {
    const r = await api<{ reply: string }>('POST', '/assistant/chat', { messages: next.slice(-MAX) });
    update({ msgs: [...next, { role: 'assistant', content: r.reply }], busy: false });
    return true;
  } catch (e) {
    update({ msgs: before, busy: false, error: (e as Error).message });
    return false;
  }
}
const clear = () => update({ msgs: [], error: '' });
const useChat = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => chat);
export const useSharesData = () => useData().data?.settings.assistant_share_data === '1';

export function MarkdownText({ text }: { text: string }) {
  return (
    <div className="md">
      <Markdown remarkPlugins={[remarkGfm]} components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noreferrer noopener" /> }}>{text}</Markdown>
    </div>
  );
}

const EXAMPLES = ['Como montar uma reserva de emergência?', 'Qual a diferença entre CDB e Tesouro Selic?', 'Me ajude a organizar um orçamento 50/30/20'];
const DATA_EXAMPLES = ['Onde mais gastei este mês?', 'Quanto falta pagar nas faturas?', 'Como foram meus gastos nos últimos 3 meses?'];

export function ChatView({ large }: { large?: boolean }) {
  const { data } = useData();
  const shares = useSharesData();
  const { msgs, busy, error } = useChat();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const ready = data?.settings.openrouter_key_set === '1';
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy]);
  const submit = async (t = text) => {
    if (!t.trim() || busy) return;
    setText('');
    if (!(await send(t))) setText(t);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn('min-h-0 flex-1 space-y-3 overflow-y-auto py-3 text-sm', large ? 'px-6' : 'px-4')}>
        {!ready ? (
          <p className="text-muted">Para conversar, cadastre sua chave da OpenRouter em <Link to="/configuracoes#assistente" className="text-accent underline">Configurações → Conexões</Link>. Tem opção gratuita.</p>
        ) : msgs.length === 0 ? (
          <div className="space-y-3">
            <p className="text-muted">{shares
              ? 'Pergunte sobre suas finanças. O assistente recebe um resumo das suas contas, faturas e transações dos últimos 90 dias a cada pergunta.'
              : 'Pergunte o que quiser. O assistente não vê suas contas nem transações; vai para a OpenRouter só o que você escrever aqui.'}</p>
            <div className="flex flex-wrap gap-2">
              {(shares ? DATA_EXAMPLES : EXAMPLES).map((e) => <button key={e} type="button" onClick={() => submit(e)} className="rounded-full border border-line px-3 py-1.5 text-xs text-muted transition hover:border-accent hover:text-fg">{e}</button>)}
            </div>
          </div>
        ) : msgs.map((m, i) => (
          m.role === 'user'
            ? <div key={i} className={cn('ml-auto w-fit whitespace-pre-wrap break-words rounded-2xl bg-accent-soft px-3 py-2', large ? 'max-w-[70%]' : 'max-w-[85%]')}>{m.content}</div>
            : <div key={i} className={cn('w-fit break-words rounded-2xl bg-surface-2 px-3 py-2', large ? 'max-w-[85%]' : 'max-w-[92%]')}><MarkdownText text={m.content} /></div>
        ))}
        {busy && <div className="w-fit animate-pulse rounded-2xl bg-surface-2 px-3 py-2 text-muted">Pensando…</div>}
        {error && <p className="text-xs text-danger">{error}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className={cn('flex items-end gap-2 border-t border-line', large ? 'p-4' : 'p-3')}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} disabled={!ready} rows={large ? 2 : 1} maxLength={8000}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          placeholder={ready ? 'Escreva… (Enter envia, Shift+Enter quebra linha)' : 'Configure a chave primeiro'} aria-label="Mensagem"
          className="max-h-40 min-h-9 flex-1 resize-none rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-50" />
        <IconButton icon={Send} label="Enviar" type="submit" disabled={!ready || busy || !text.trim()} className="size-9 bg-accent text-accent-fg hover:bg-accent hover:text-accent-fg disabled:opacity-40" />
      </form>
    </div>
  );
}

export function ClearChatButton() {
  const { msgs } = useChat();
  return msgs.length ? <IconButton icon={Eraser} label="Limpar conversa" onClick={clear} /> : null;
}

export function AssistantChat() {
  const [open, setOpen] = useState(false);
  const shares = useSharesData();
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  if (pathname === '/assistente') return null;
  return !open ? (
    <button type="button" onClick={() => setOpen(true)} aria-label="Abrir assistente" title="Assistente"
      className="fixed bottom-24 right-6 z-40 flex size-12 items-center justify-center rounded-full bg-accent text-accent-fg shadow-soft transition hover:scale-105 md:bottom-5 md:right-5">
      <MessageCircle className="size-5" />
    </button>
  ) : (
    <div role="dialog" aria-label="Assistente" className="animate-pop fixed bottom-5 right-5 z-40 flex h-[min(560px,80vh)] w-[min(400px,calc(100vw-2.5rem))] flex-col rounded-3xl border border-line bg-surface shadow-soft">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Bot className="size-4 text-accent" />
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Assistente</p><p className="truncate text-[11px] text-muted">{shares ? 'Lê seus dados financeiros' : 'Só conversa · não vê seus dados'}</p></div>
        <ClearChatButton />
        <Link to="/assistente" aria-label="Abrir em tela cheia" title="Abrir em tela cheia" className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-fg"><Maximize2 className="size-4" /></Link>
        <IconButton icon={X} label="Fechar" onClick={() => setOpen(false)} />
      </div>
      <ChatView />
    </div>
  );
}

export function AssistantSettings() {
  const { data } = useData();
  const action = useAction();
  const s = data?.settings ?? {};
  const keySet = s.openrouter_key_set === '1';
  const shares = s.assistant_share_data === '1';
  const [key, setKey] = useState('');
  const [model, setModel] = useState(s.openrouter_model ?? '');
  useEffect(() => setModel(s.openrouter_model ?? ''), [s.openrouter_model]);
  const save = async () => {
    await action('PUT', '/settings', { ...(key.trim() ? { openrouter_api_key: key.trim() } : {}), openrouter_model: model.trim() }, 'Assistente configurado');
    setKey('');
  };
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-surface-2 p-3 text-xs text-muted">
        {shares ? <>
          <p>O assistente <b className="text-fg">lê seus dados</b>. A cada pergunta, vai para a OpenRouter (e para a empresa do modelo escolhido) um resumo com:</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            <li>saldo de cada conta;</li>
            <li>cartões: limite, quanto está usado e as faturas (situação, total e vencimento);</li>
            <li>receitas e despesas de cada um dos últimos 12 meses;</li>
            <li>gastos por categoria neste mês e no anterior, com os orçamentos;</li>
            <li>metas, recorrências ativas e quem te deve;</li>
            <li>transações dos últimos 90 dias (até 400): data, nome, tipo, valor, categoria e conta ou cartão.</li>
          </ul>
          <p className="mt-1.5">Não vão: investimentos, Imposto de Renda, observações, números de cartão, senhas e chaves. Não cole documentos no chat.</p>
        </> : <>Só conversa: o assistente <b className="text-fg">não vê</b> suas contas, transações ou saldos. Vai para a OpenRouter apenas o que você digitar no chat. Não cole documentos no chat.</>}
      </div>
      <div className="flex items-start justify-between gap-4 rounded-xl border border-line p-3">
        <div className="text-sm">
          <p className="font-medium">Deixar o assistente ler meus dados</p>
          <p className="mt-0.5 text-xs text-muted">Desligado por padrão. Ao ligar, seus dados financeiros saem deste computador a cada pergunta. Desligue quando quiser.</p>
        </div>
        <Toggle checked={shares} label="Deixar o assistente ler meus dados"
          onChange={(v) => action('PUT', '/settings', { assistant_share_data: v ? '1' : '0' }, v ? 'O assistente agora lê seus dados' : 'O assistente não lê mais seus dados')} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Chave da API ${keySet ? '(salva)' : ''}`} hint="Crie em openrouter.ai → Keys. Fica só neste computador e não vai para o backup.">
          <Input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={keySet ? '••••••••' : 'sk-or-…'} />
        </Field>
        <Field label="Modelo" hint="ID do modelo na OpenRouter. Vazio = openrouter/auto (escolhe sozinho, pago).">
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="openrouter/auto" maxLength={120} />
        </Field>
      </div>
      <p className="rounded-xl border border-line p-3 text-xs text-muted">
        <b className="text-fg">Dá para usar de graça.</b> Crie a conta e a chave na OpenRouter sem colocar crédito e, em Modelo, use{' '}
        <button type="button" className="text-accent underline" onClick={() => setModel('openrouter/free')}>openrouter/free</button>{' '}
        (escolhe um modelo gratuito) ou qualquer ID terminado em <code>:free</code>. Os gratuitos têm limite de perguntas por minuto e por dia,
        e alguns provedores podem guardar o que é enviado; confira em openrouter.ai → Settings → Privacy.
      </p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={save}>Salvar</Button>
        {keySet && <Button variant="ghost" onClick={() => action('PUT', '/settings', { openrouter_api_key: '' }, 'Chave removida')}>Remover chave</Button>}
      </div>
    </div>
  );
}
