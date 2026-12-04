import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate, Link } from 'react-router';
import {
  LayoutDashboard, ArrowLeftRight, Landmark, CreditCard, ReceiptText, PieChart, Target, Repeat, BarChart3, Settings,
  Search, Plus, Bell, LineChart, Menu, X, Eye, EyeOff, CalendarRange, ChevronDown, Sparkles, FileText, HandCoins, Bot, type LucideIcon,
} from 'lucide-react';
import { Badge, Button, IconButton, Input, cn } from './ui.tsx';
import { useTxModal } from './TransactionModal.tsx';
import { AssistantChat } from './Assistant.tsx';
import { useLedger } from '../lib/ledger.ts';
import { useAction } from '../lib/api.ts';
import { PRESETS, usePeriod } from '../lib/period.tsx';
import { fmtDate } from '../lib/format.ts';

const NAV: [string, string, LucideIcon][] = [
  ['/', 'Dashboard', LayoutDashboard], ['/transacoes', 'Transações', ArrowLeftRight], ['/contas', 'Contas', Landmark],
  ['/cartoes', 'Cartões', CreditCard], ['/faturas', 'Faturas', ReceiptText], ['/pessoas', 'A receber', HandCoins], ['/orcamentos', 'Orçamentos', PieChart],
  ['/investimentos', 'Investimentos', LineChart], ['/imposto-de-renda', 'Imposto de Renda', FileText], ['/metas', 'Metas', Target], ['/recorrencias', 'Recorrências', Repeat], ['/relatorios', 'Relatórios', BarChart3],
  ['/assistente', 'Assistente', Bot], ['/configuracoes', 'Configurações', Settings],
];
const WITH_PERIOD = ['/', '/transacoes', '/relatorios'];

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 px-2">
      <span className="flex size-8 items-center justify-center rounded-xl bg-accent text-accent-fg">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 16l5-5 4 4 7-8" /></svg>
      </span>
      <span className="text-[15px] font-semibold tracking-tight">Finanças</span>
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="mt-6 flex flex-col gap-0.5">
      {NAV.map(([to, label, Icon]) => (
        <NavLink key={to} to={to} end={to === '/'} onClick={onNavigate}
          className={({ isActive }) => cn('group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition',
            isActive ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:bg-surface-2/60 hover:text-fg')}>
          {({ isActive }) => <><Icon className={cn('size-4 transition', isActive && 'text-accent')} />{label}</>}
        </NavLink>
      ))}
    </nav>
  );
}

function PeriodPicker() {
  const p = usePeriod();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <Button size="md" icon={CalendarRange} onClick={() => setOpen(!open)} className="max-sm:px-2.5" aria-haspopup="menu" aria-expanded={open}>
        <span className="max-sm:hidden">{p.preset === 'custom' ? `${fmtDate(p.from)} – ${fmtDate(p.to)}` : p.label}</span>
        <ChevronDown className="size-3.5 text-muted" />
      </Button>
      {open && (
        <div role="menu" className="animate-pop absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-soft">
          {PRESETS.filter(([k]) => k !== 'custom').map(([k, label]) => (
            <button key={k} role="menuitemradio" aria-checked={p.preset === k} onClick={() => { p.setPreset(k); setOpen(false); }}
              className={cn('flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2', p.preset === k && 'text-accent')}>
              {label}
            </button>
          ))}
          <div className="mt-1 border-t border-line p-2">
            <p className="mb-2 text-xs text-muted">Período personalizado</p>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={p.from} onChange={(e) => e.target.value && p.setCustom(e.target.value, p.to)} className="h-8 px-2 text-xs" aria-label="Data inicial" />
              <Input type="date" value={p.to} onChange={(e) => e.target.value && p.setCustom(p.from, e.target.value)} className="h-8 px-2 text-xs" aria-label="Data final" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Notifications() {
  const { ledger } = useLedger();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const alerts = ledger?.alerts ?? [];
  const urgent = alerts.filter((a) => a.level !== 'info').length;
  return (
    <div ref={ref} className="relative">
      <IconButton icon={Bell} label="Notificações" onClick={() => setOpen(!open)} className="size-10 rounded-xl" />
      {alerts.length > 0 && <span className={cn('pointer-events-none absolute right-2 top-2 size-2 rounded-full ring-2 ring-bg', urgent ? 'bg-danger' : 'bg-muted')} />}
      {open && (
        <div className="animate-pop absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-1.5 shadow-soft">
          <p className="px-3 pt-2 pb-1 text-xs font-medium text-muted">Alertas</p>
          {alerts.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted">Tudo em dia por aqui.</p>}
          {alerts.map((a) => (
            <Link key={a.id} to={a.href} onClick={() => setOpen(false)} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2">
              <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', a.level === 'danger' ? 'bg-danger' : a.level === 'warn' ? 'bg-warn' : 'bg-muted')} />
              <span><span className="block text-sm">{a.title}</span><span className="block text-xs text-muted">{a.detail}</span></span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function useClickOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  });
}

export function Layout({ children }: { children: ReactNode }) {
  const openTx = useTxModal();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { data } = useLedger();
  const action = useAction();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState('');
  const hidden = data?.settings.hide_values === '1';
  useEffect(() => setDrawer(false), [pathname]);

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line px-3 py-5 lg:flex print:hidden">
        <Brand />
        <NavList />
        <div className="mt-auto px-3 text-[11px] leading-relaxed text-muted">
          Dados salvos apenas neste computador.
        </div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <aside className="animate-pop absolute inset-y-0 left-0 w-72 border-r border-line bg-bg px-3 py-5">
            <div className="flex items-center justify-between"><Brand /><IconButton icon={X} label="Fechar menu" onClick={() => setDrawer(false)} /></div>
            <NavList onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 print:hidden items-center gap-2 border-b border-line bg-bg/80 px-4 backdrop-blur-xl md:px-8">
          <IconButton icon={Menu} label="Abrir menu" onClick={() => setDrawer(true)} className="size-10 rounded-xl lg:hidden" />
          <form className="relative max-w-sm flex-1" onSubmit={(e) => { e.preventDefault(); navigate(`/transacoes?q=${encodeURIComponent(q)}`); }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar transações…" className="pl-9" aria-label="Buscar transações" />
          </form>
          <div className="ml-auto flex items-center gap-1.5">
            {WITH_PERIOD.includes(pathname) && <PeriodPicker />}
            <IconButton icon={hidden ? EyeOff : Eye} label={hidden ? 'Mostrar valores' : 'Ocultar valores'} className="size-10 rounded-xl max-sm:hidden"
              onClick={() => action('PUT', '/settings', { hide_values: hidden ? '0' : '1' })} />
            <Notifications />
            <Button variant="primary" icon={Plus} onClick={() => openTx()} className="max-md:hidden">Nova transação</Button>
          </div>
        </header>

        {data?.settings.demo_active === '1' && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-accent-soft px-4 py-2 text-center text-xs">
            <span className="flex items-center gap-1.5"><Sparkles className="size-3.5 text-accent" /> Você está vendo <Badge tone="accent">dados de demonstração</Badge></span>
            <Link to="/configuracoes#dados" className="font-medium text-accent hover:underline">Limpar e começar com meus dados →</Link>
          </div>
        )}

        <main className={cn('mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:px-8 md:py-8', hidden && 'blur-values')}>
          <div key={pathname.split('/')[1]} className="animate-fade-up">{children}</div>
        </main>
      </div>

      <button onClick={() => openTx()} aria-label="Nova transação"
        className="fixed bottom-5 right-5 z-30 flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-fg shadow-soft transition active:scale-95 md:hidden">
        <Plus className="size-6" />
      </button>
      <AssistantChat />
    </div>
  );
}
