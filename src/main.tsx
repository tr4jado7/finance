import { Component, StrictMode, useEffect, useState, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import './index.css';
import { api, queryClient, useData } from './lib/api.ts';
import { setDateFormat } from './lib/format.ts';
import { PeriodProvider } from './lib/period.tsx';
import { Layout } from './components/Layout.tsx';
import { TxModalProvider } from './components/TransactionModal.tsx';
import { Button, ConfirmHost, FormError, Input, PageSkeleton, Toaster } from './components/ui.tsx';

const page = <T,>(load: () => Promise<T>) => lazy(() => (load() as Promise<{ default: ComponentType }>)
  .then((m) => { sessionStorage.removeItem('fin.reloaded'); return m; })
  .catch((e) => {
    if (!sessionStorage.getItem('fin.reloaded')) {
      sessionStorage.setItem('fin.reloaded', '1');
      location.reload();
      return new Promise<never>(() => {});
    }
    throw e;
  }));
const Dashboard = page(() => import('./pages/Dashboard.tsx'));
const Transactions = page(() => import('./pages/Transactions.tsx'));
const Accounts = page(() => import('./pages/Accounts.tsx'));
const AccountStatement = page(() => import('./pages/AccountStatement.tsx'));
const Cards = page(() => import('./pages/Cards.tsx'));
const Invoices = page(() => import('./pages/Invoices.tsx'));
const Budgets = page(() => import('./pages/Budgets.tsx'));
const Goals = page(() => import('./pages/Goals.tsx'));
const Recurring = page(() => import('./pages/Recurring.tsx'));
const Reports = page(() => import('./pages/Reports.tsx'));
const Settings = page(() => import('./pages/Settings.tsx'));
const Investments = page(() => import('./pages/Investments.tsx'));
const Tax = page(() => import('./pages/Tax.tsx'));
const People = page(() => import('./pages/People.tsx'));
const AssistantPage = page(() => import('./pages/AssistantPage.tsx'));

class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-16 max-w-md rounded-3xl border border-line bg-surface p-8 text-center">
        <p className="font-medium">Algo deu errado ao abrir esta tela.</p>
        <p className="mt-1 text-sm text-muted">Seus dados estão salvos. Recarregar costuma resolver (por exemplo, depois de uma atualização do app).</p>
        <p className="mt-3 break-words text-xs text-muted/70">{this.state.error.message}</p>
        <Button variant="primary" className="mt-5" onClick={() => location.reload()}>Recarregar</Button>
      </div>
    );
  }
}
function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <PageErrorBoundary resetKey={pathname}>{children}</PageErrorBoundary>;
}

function Preferences() {
  const { data } = useData();
  const theme = data?.settings.theme ?? localStorage.getItem('fin.theme') ?? 'dark';
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('fin.theme', theme);
  }, [theme]);
  if (data) setDateFormat(data.settings.date_format);
  return null;
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError('');
    try { await api('POST', '/auth/login', { password }); onDone(); } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  };
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <form onSubmit={submit} className="animate-pop w-full max-w-sm rounded-3xl border border-line bg-surface p-8 shadow-soft">
        <div className="mb-5 flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent"><Lock className="size-5" /></div>
        <h1 className="text-lg font-semibold">Finanças bloqueado</h1>
        <p className="mt-1 mb-5 text-sm text-muted">Digite sua senha local para continuar.</p>
        <Input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Senha" aria-label="Senha" />
        <FormError error={error} />
        <Button type="submit" variant="primary" loading={loading} className="mt-4 w-full">Entrar</Button>
      </form>
    </div>
  );
}

function AuthGate() {
  const status = useQuery({ queryKey: ['auth'], queryFn: () => api<{ required: boolean; authenticated: boolean }>('GET', '/auth/status') });
  useEffect(() => {
    const h = () => status.refetch();
    window.addEventListener('fin:locked', h);
    return () => window.removeEventListener('fin:locked', h);
  }, [status]);
  if (status.isLoading) return null;
  if (status.data && !status.data.authenticated) return <Login onDone={() => queryClient.invalidateQueries()} />;
  return (
    <TxModalProvider>
      <Preferences />
      <Layout>
        <RouteErrorBoundary>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/transacoes" element={<Transactions />} />
            <Route path="/contas" element={<Accounts />} />
            <Route path="/contas/:id" element={<AccountStatement />} />
            <Route path="/cartoes" element={<Cards />} />
            <Route path="/faturas" element={<Invoices />} />
            <Route path="/pessoas" element={<People />} />
            <Route path="/assistente" element={<AssistantPage />} />
            <Route path="/orcamentos" element={<Budgets />} />
            <Route path="/metas" element={<Goals />} />
            <Route path="/recorrencias" element={<Recurring />} />
            <Route path="/relatorios" element={<Reports />} />
            <Route path="/configuracoes" element={<Settings />} />
            <Route path="/investimentos/*" element={<Investments />} />
            <Route path="/imposto-de-renda/*" element={<Tax />} />
            <Route path="*" element={<Dashboard />} />
          </Routes>
        </Suspense>
        </RouteErrorBoundary>
      </Layout>
    </TxModalProvider>
  );
}

document.documentElement.classList.toggle('dark', (localStorage.getItem('fin.theme') ?? 'dark') === 'dark');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <PeriodProvider>
          <AuthGate />
          <Toaster />
          <ConfirmHost />
        </PeriodProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
