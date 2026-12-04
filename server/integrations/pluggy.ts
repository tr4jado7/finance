const API = 'https://api.pluggy.ai';

export interface PluggyItem {
  id: string; status: string; executionStatus?: string; lastUpdatedAt?: string | null; consentExpiresAt?: string | null;
  connector?: { id: number; name: string } | null; error?: { code?: string; message?: string } | null;
}
export interface PluggyAccount {
  id: string; itemId: string; type: 'BANK' | 'CREDIT'; subtype?: string; name: string; marketingName?: string | null; number?: string;
  balance: number; currencyCode: string; creditData?: { creditLimit?: number | null; availableCreditLimit?: number | null } | null;
}
export interface PluggyBill { id: string; dueDate: string; totalAmount: number }
export interface PluggyTx {
  id: string; date: string; description: string; amount: number; currencyCode: string; type: 'DEBIT' | 'CREDIT';
  status: 'POSTED' | 'PENDING'; providerId?: string | null; operationType?: string | null;
  creditCardMetadata?: { installmentNumber?: number; totalInstallments?: number; totalAmount?: number; purchaseDate?: string; billId?: string; payeeMCC?: number | null } | null;
}

export class PluggyError extends Error {
  status: number;
  constructor(message: string, status = 0) { super(message); this.status = status; }
}

export class PluggyClient {
  private apiKey: string | null = null;
  private keyAt = 0;
  private clientId: string; private clientSecret: string; private fetchImpl: typeof fetch;
  constructor(clientId: string, clientSecret: string, fetchImpl: typeof fetch = fetch) { this.clientId = clientId; this.clientSecret = clientSecret; this.fetchImpl = fetchImpl; }

  async auth() {
    if (this.apiKey && Date.now() - this.keyAt < 90 * 60e3) return this.apiKey;
    const r = await this.fetchImpl(`${API}/auth`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: this.clientId, clientSecret: this.clientSecret }), signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => null) as { apiKey?: string; message?: string } | null;
    if (!r.ok || !j?.apiKey) throw new PluggyError(r.status === 401 || r.status === 403 ? 'Client ID ou Client Secret inválidos' : j?.message ?? `Falha na autenticação (HTTP ${r.status})`, r.status);
    this.apiKey = j.apiKey; this.keyAt = Date.now();
    return this.apiKey;
  }

  private async get<T>(path: string): Promise<T> {
    const key = await this.auth();
    const r = await this.fetchImpl(`${API}${path}`, { headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000) });
    const j = await r.json().catch(() => null) as (T & { message?: string }) | null;
    if (!r.ok) throw new PluggyError(r.status === 404 ? 'Não encontrado na Pluggy (confira o ID do item)' : j?.message ?? `Erro HTTP ${r.status}`, r.status);
    return j as T;
  }

  item(id: string) { return this.get<PluggyItem>(`/items/${encodeURIComponent(id)}`); }
  async listItems(): Promise<PluggyItem[] | null> {
    try {
      const out: PluggyItem[] = [];
      let q: string | null = '';
      for (let page = 0; q !== null && page < 20; page++) {
        const j: { results: PluggyItem[]; next?: string | null } = await this.get(`/v2/items${q}`);
        out.push(...j.results);
        q = j.next ?? null;
      }
      return out;
    } catch (e) {
      if (e instanceof PluggyError && (e.status === 401 || e.status === 403 || e.status === 404)) return null;
      throw e;
    }
  }
  async accounts(itemId: string) { return (await this.get<{ results: PluggyAccount[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`)).results; }
  async bills(accountId: string) {
    try { return (await this.get<{ results: PluggyBill[] }>(`/bills?accountId=${encodeURIComponent(accountId)}`)).results; }
    catch { return []; }
  }
  async transactions(accountId: string, dateFrom: string) {
    const out: PluggyTx[] = [];
    let q: string | null = `?accountId=${encodeURIComponent(accountId)}&dateFrom=${dateFrom}`;
    for (let page = 0; q && page < 200; page++) {
      const j: { results: PluggyTx[]; next: string | null } = await this.get(`/v2/transactions${q}`);
      out.push(...j.results);
      q = j.next;
    }
    return out;
  }
}

export const cents = (v: number) => Math.round(v * 100);
export function brDate(iso: string) {
  if (/T00:00:00(\.000)?Z$/.test(iso) || /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.slice(0, 10);
  const d = new Date(new Date(iso).getTime() - 3 * 3600e3);
  return d.toISOString().slice(0, 10);
}
