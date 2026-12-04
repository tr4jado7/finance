import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { AppData } from '../../shared/finance.ts';
import { toast } from '../components/ui.tsx';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-finance-app': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Não foi possível falar com o aplicativo. Ele ainda está aberto?');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401) window.dispatchEvent(new Event('fin:locked'));
    throw new ApiError(r.status, data.error ?? 'Falha ao comunicar com o servidor');
  }
  return data as T;
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true } },
});

export const useData = () => useQuery({ queryKey: ['data'], queryFn: () => api<AppData>('GET', '/data') });

export function useAction() {
  const qc = useQueryClient();
  return useCallback(async <T = unknown,>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, success?: string) => {
    const r = await api<T>(method, path, body);
    await qc.invalidateQueries();
    if (success) toast(success);
    return r;
  }, [qc]);
}
