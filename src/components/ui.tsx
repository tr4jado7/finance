import { useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Link, type To } from 'react-router';
import { AlertTriangle, CheckCircle2, Loader2, X, XCircle, type LucideIcon } from 'lucide-react';
import { money } from '../lib/format.ts';

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const btnStyles: Record<BtnVariant, string> = {
  primary: 'bg-accent text-accent-fg hover:brightness-110 shadow-soft',
  secondary: 'bg-surface-2 text-fg border border-line hover:border-muted/40',
  ghost: 'text-muted hover:text-fg hover:bg-surface-2',
  danger: 'bg-danger-soft text-danger hover:bg-danger hover:text-white',
};
export function Button({ variant = 'secondary', size = 'md', icon: Icon, loading, className, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; icon?: LucideIcon; loading?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || loading}
      className={cn('inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 active:scale-[.98] disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm', btnStyles[variant], className)}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon && <Icon className="size-4" />}
      {children}
    </button>
  );
}
export function IconButton({ icon: Icon, label, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" {...p} aria-label={label} title={label}
      className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-accent', className)}>
      <Icon className="size-4" />
    </button>
  );
}

export function Card({ className, children, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div {...p} className={cn('rounded-2xl border border-line bg-surface', className)}>{children}</div>;
}
export function CardHeader({ title, subtitle, action, icon: Icon }: { title: string; subtitle?: ReactNode; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2 text-sm font-semibold">{Icon && <Icon className="size-4 text-muted" />}{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const fieldBase = 'w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-muted/70 transition focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent-soft disabled:opacity-60';
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn(fieldBase, 'h-10', className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cn(fieldBase, 'min-h-20 py-2', className)} />;
export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={cn(fieldBase, 'h-10 cursor-pointer appearance-none bg-[length:16px] bg-[right_10px_center] bg-no-repeat pr-8', className)}
    style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2385858f' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}>
    {children}
  </select>
);
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}
export function MoneyInput({ value, onChange, large, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void; large?: boolean }) {
  return (
    <div className="relative">
      <span className={cn('pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted', large ? 'text-lg' : 'text-sm')}>R$</span>
      <input {...p} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ''))} placeholder="0,00"
        className={cn(fieldBase, 'num pl-10', large ? 'h-14 text-2xl font-semibold' : 'h-10')} />
    </div>
  );
}
export function TabNav({ items, label, replace, children }: { items: { to: To; label: string; active: boolean }[]; label: string; replace?: boolean; children: ReactNode }) {
  return (
    <div className="gap-6 lg:grid lg:grid-cols-[210px_1fr]">
      <nav aria-label={label} className="mb-4 flex gap-1 overflow-x-auto border-b border-line lg:sticky lg:top-20 lg:mb-0 lg:flex-col lg:self-start lg:border-0 print:hidden">
        {items.map((t) => (
          <Link key={t.label} to={t.to} replace={replace} aria-current={t.active ? 'page' : undefined}
            className={cn('shrink-0 rounded-lg px-3 py-2 text-sm transition', t.active ? 'bg-accent-soft font-medium text-accent' : 'text-muted hover:bg-surface-2 hover:text-fg')}>
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; icon?: LucideIcon }[]; className?: string }) {
  return (
    <div role="radiogroup" className={cn('grid gap-1 rounded-xl border border-line bg-surface-2 p-1', className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn('flex h-9 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium transition',
            value === o.value ? 'bg-surface text-fg shadow-soft ring-1 ring-line' : 'text-muted hover:text-fg')}>
          {o.icon && <o.icon className="size-4 shrink-0" />}<span className="truncate">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full transition', checked ? 'bg-accent' : 'bg-line')}>
      <span className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}
export const ColorPicker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  const colors = ['#22c55e', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#7c3aed', '#a855f7', '#ec4899', '#ef4444', '#f97316', '#eab308', '#64748b', '#27272a'];
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => (
        <button key={c} type="button" aria-label={`Cor ${c}`} onClick={() => onChange(c)}
          className={cn('size-7 rounded-full ring-offset-2 ring-offset-surface transition', value === c ? 'ring-2 ring-fg' : 'hover:scale-110')} style={{ background: c }} />
      ))}
    </div>
  );
};

export function Money({ value, className, signed, tone }: { value: number; className?: string; signed?: boolean; tone?: 'auto' | 'income' | 'expense' }) {
  const t = tone === 'auto' ? (value < 0 ? 'expense' : 'income') : tone;
  const text = signed && value > 0 ? '+' + money(value) : money(value);
  return <span className={cn('money num', t === 'income' && 'text-accent', t === 'expense' && 'text-danger', className)}>{text}</span>;
}
export function Badge({ tone = 'muted', children, className }: { tone?: 'accent' | 'muted' | 'warn' | 'danger' | 'info'; children: ReactNode; className?: string }) {
  const tones = {
    accent: 'bg-accent-soft text-accent', muted: 'bg-surface-2 text-muted', warn: 'bg-warn/10 text-warn',
    danger: 'bg-danger-soft text-danger', info: 'bg-sky-500/10 text-sky-500',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap', tones[tone], className)}>{children}</span>;
}
export function Progress({ value, color, className }: { value: number; color?: string; className?: string }) {
  const auto = value >= 1 ? 'var(--danger)' : value >= 0.7 ? 'var(--warn)' : 'var(--accent)';
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-2', className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${Math.min(100, Math.max(0, value * 100))}%`, background: color ?? auto }} />
    </div>
  );
}
export function Tip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-60 -translate-x-1/2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-normal text-fg opacity-0 shadow-soft transition group-hover:opacity-100">
        {text}
      </span>
    </span>
  );
}
export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-surface-2 text-muted"><Icon className="size-5" /></div>
      <p className="text-sm font-medium">{title}</p>
      {text && <p className="mt-1 max-w-xs text-xs text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton rounded-xl', className)} />;
export function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-48" />
      <div className="grid gap-4 md:grid-cols-3"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
      <Skeleton className="h-72" />
    </div>
  );
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Card className="p-2">
      <EmptyState icon={AlertTriangle} title="Não foi possível carregar os dados" text={error instanceof Error ? error.message : String(error)}
        action={onRetry && <Button onClick={onRetry}>Tentar novamente</Button>} />
    </Card>
  );
}

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }:
  { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('[data-autofocus],input:not([type=hidden]),select,textarea')?.focus(), 30);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={cn('animate-pop relative flex max-h-[92vh] w-full flex-col rounded-t-3xl border border-line bg-surface shadow-soft sm:rounded-3xl',
          size === 'sm' ? 'sm:max-w-md' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
          <div>
            <h2 className="text-base font-semibold">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          <IconButton icon={X} label="Fechar" onClick={onClose} className="-mr-2" />
        </div>
        <div className="overflow-y-auto px-6 pb-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

function createStore<T>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set: (v: T) => { state = v; subs.forEach((s) => s()); },
    subscribe: (s: () => void) => { subs.add(s); return () => { subs.delete(s); }; },
  };
}

type ToastItem = { id: number; text: string; kind: 'success' | 'error' };
const toasts = createStore<ToastItem[]>([]);
let toastId = 0;
export function toast(text: string, kind: ToastItem['kind'] = 'success') {
  const id = ++toastId;
  toasts.set([...toasts.get(), { id, text, kind }]);
  setTimeout(() => toasts.set(toasts.get().filter((t) => t.id !== id)), 3500);
}
export function Toaster() {
  const items = useSyncExternalStore(toasts.subscribe, toasts.get);
  return createPortal(
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2 md:bottom-6" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="animate-pop flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm shadow-soft">
          {t.kind === 'success' ? <CheckCircle2 className="size-4 text-accent" /> : <XCircle className="size-4 text-danger" />}
          {t.text}
        </div>
      ))}
    </div>,
    document.body,
  );
}

type ConfirmReq = { title: string; message: string; confirmLabel?: string; danger?: boolean; resolve: (v: boolean) => void };
const confirmStore = createStore<ConfirmReq | null>(null);
export const confirm = (o: Omit<ConfirmReq, 'resolve'>) => new Promise<boolean>((resolve) => confirmStore.set({ ...o, resolve }));
export function ConfirmHost() {
  const req = useSyncExternalStore(confirmStore.subscribe, confirmStore.get);
  const close = (v: boolean) => { req?.resolve(v); confirmStore.set(null); };
  return (
    <Modal open={!!req} onClose={() => close(false)} title={req?.title ?? ''} size="sm"
      footer={<>
        <Button variant="ghost" onClick={() => close(false)}>Cancelar</Button>
        <Button data-autofocus variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{req?.confirmLabel ?? 'Confirmar'}</Button>
      </>}>
      <p className="whitespace-pre-line text-sm text-muted">{req?.message}</p>
    </Modal>
  );
}

export function useForm<T>(initial: () => T, resetKey: unknown) {
  const [form, setForm] = useState<T>(initial);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const init = useRef(initial);
  init.current = initial;
  useEffect(() => { setForm(init.current()); setError(''); }, [resetKey]);
  const set = <K extends keyof T>(k: K, v: T[K]) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (fn: () => Promise<unknown>) => {
    setSaving(true); setError('');
    try { await fn(); return true; } catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; } finally { setSaving(false); }
  };
  return { form, set, setForm, error, setError, saving, submit };
}
export const FormError = ({ error }: { error: string }) =>
  error ? <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div> : null;
