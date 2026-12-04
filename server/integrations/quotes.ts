export interface Quote { ticker: string; date: string; unitPriceCents: number }
export interface IndexValue { code: 'CDI' | 'IPCA' | 'IBOV'; month: string; pct: number }

async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'gestor-financeiro-local' } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body as { message?: string } | null)?.message ?? `HTTP ${r.status}`);
  return body;
}
const localDate = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const br = (key: string, day = '01') => `${day}/${key.slice(5, 7)}/${key.slice(0, 4)}`;

export async function bcbMonthly(code: 'CDI' | 'IPCA', fromMonth: string, toMonth: string): Promise<IndexValue[]> {
  const series = code === 'CDI' ? 4391 : 433;
  const rows = await getJson(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=${br(fromMonth)}&dataFinal=${br(toMonth, '28')}`) as { data: string; valor: string }[];
  return rows.map((r) => ({ code, month: `${r.data.slice(6, 10)}-${r.data.slice(3, 5)}`, pct: Number(r.valor) })).filter((r) => Number.isFinite(r.pct));
}

export function monthlyFromCloses(points: { month: string; close: number }[]): { month: string; pct: number }[] {
  const out: { month: string; pct: number }[] = [];
  for (let i = 1; i < points.length; i++) if (points[i - 1].close > 0) out.push({ month: points[i].month, pct: (points[i].close / points[i - 1].close - 1) * 100 });
  return out;
}
export async function yahooIbovMonthly(): Promise<IndexValue[]> {
  const j = await getJson('https://query1.finance.yahoo.com/v8/finance/chart/%5EBVSP?range=3y&interval=1mo') as
    { chart: { result: { timestamp: number[]; indicators: { quote: { close: (number | null)[] }[] } }[] } };
  const res = j.chart.result[0];
  const pts = res.timestamp.map((t, i) => ({ month: localDate(t * 1000 + 3 * 3600e3).slice(0, 7), close: res.indicators.quote[0].close[i] ?? 0 }))
    .filter((p, i, a) => p.close > 0 && a.findIndex((q) => q.month === p.month) === i);
  return monthlyFromCloses(pts).map((p) => ({ code: 'IBOV' as const, ...p }));
}

export async function brapiQuotes(tickers: string[], token: string | null) {
  const ok: Quote[] = [], errors: { ticker: string; error: string }[] = [];
  for (const t of tickers) {
    try {
      const j = await getJson(`https://brapi.dev/api/quote/${encodeURIComponent(t)}${token ? `?token=${encodeURIComponent(token)}` : ''}`) as { results?: { symbol: string; regularMarketPrice: number; regularMarketTime: string }[] };
      const q = j.results?.[0];
      if (!q || !Number.isFinite(q.regularMarketPrice)) throw new Error('sem cotação');
      ok.push({ ticker: t, date: localDate(new Date(q.regularMarketTime).getTime()), unitPriceCents: Math.round(q.regularMarketPrice * 1e6) / 1e4 });
    } catch (e) { errors.push({ ticker: t, error: (e as Error).message }); }
  }
  return { ok, errors };
}

export async function coingeckoQuotes(symbols: string[]) {
  const ok: Quote[] = [], errors: { ticker: string; error: string }[] = [];
  const ids = new Map<string, string>();
  for (const s of symbols) {
    try {
      const j = await getJson(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(s)}`) as { coins: { id: string; symbol: string; market_cap_rank: number | null }[] };
      const c = j.coins.filter((x) => x.symbol.toUpperCase() === s.toUpperCase()).sort((a, b) => (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9))[0];
      if (c) ids.set(s, c.id); else errors.push({ ticker: s, error: 'moeda não encontrada' });
    } catch (e) { errors.push({ ticker: s, error: (e as Error).message }); }
  }
  if (ids.size) {
    try {
      const j = await getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${[...ids.values()].join(',')}&vs_currencies=brl&include_last_updated_at=true`) as Record<string, { brl: number; last_updated_at: number }>;
      for (const [s, id] of ids) {
        const p = j[id];
        if (p && Number.isFinite(p.brl)) ok.push({ ticker: s, date: localDate(p.last_updated_at * 1000), unitPriceCents: Math.round(p.brl * 1e6) / 1e4 });
        else errors.push({ ticker: s, error: 'sem cotação' });
      }
    } catch (e) { for (const s of ids.keys()) errors.push({ ticker: s, error: (e as Error).message }); }
  }
  return { ok, errors };
}
