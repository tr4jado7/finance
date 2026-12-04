import { parseMoney } from './finance.ts';

export type RowKind = 'normal' | 'investment' | 'card_payment';
export interface StatementRow { date: string; description: string; amount: number; kind: RowKind; group: string }
export interface ParsedStatement { rows: StatementRow[]; errors: number[]; openingBalance: number | null; closingBalance: number | null }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

function splitLine(line: string, delim: string) {
  const out: string[] = [];
  let cur = '', quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === delim && !quoted) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function toISODate(raw: string) {
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

function classify(hist: string, desc: string): RowKind {
  const h = norm(hist), d = norm(desc);
  if (/^(aplicacao|resgate)\b/.test(h) || (h === 'estorno' && /^aplicacao/.test(d))) return 'investment';
  if (/fatura/.test(d) && /^pagamento/.test(h)) return 'card_payment';
  if (/^pagamento (de |da )?fatura/.test(h)) return 'card_payment';
  return 'normal';
}

export function parseStatement(text: string): ParsedStatement {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  let hi = -1, delim = ';', head: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 40) && hi < 0; i++) {
    if (!lines[i].trim()) continue;
    const d = (lines[i].match(/;/g)?.length ?? 0) >= (lines[i].match(/,/g)?.length ?? 0) ? ';' : ',';
    const h = splitLine(lines[i], d).map(norm);
    if (h.some((c) => c.startsWith('data') || c === 'date') && h.some((c) => /valor|amount|value/.test(c))) { hi = i; delim = d; head = h; }
  }
  if (hi < 0) throw new Error('Não encontrei o cabeçalho com colunas de data e valor.');
  const di = head.findIndex((h) => h.startsWith('data') || h === 'date');
  const find = (re: RegExp) => head.findIndex((h, i) => i !== di && re.test(h));
  const vi = find(/valor|amount|value/);
  const hist = find(/historico|^tipo|lancamento/);
  const desc = find(/descricao|description|title|estabelecimento/);
  const si = find(/saldo|balance/);
  if (hist < 0 && desc < 0) throw new Error('Não encontrei a coluna de descrição.');

  const rows: StatementRow[] = [];
  const errors: number[] = [];
  const balances: { amount: number; saldo: number }[] = [];
  for (let i = hi + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const c = splitLine(lines[i], delim);
    const date = toISODate(c[di] ?? '');
    const amount = parseMoney((c[vi] ?? '').replace(/^\+/, ''));
    const h = hist >= 0 ? c[hist] ?? '' : '', d = desc >= 0 ? c[desc] ?? '' : '';
    const description = [h, d].filter(Boolean).join(' — ').slice(0, 200);
    if (!date || amount === null || !description) { errors.push(i + 1); continue; }
    rows.push({ date, description, amount, kind: classify(h, d), group: norm(d || h) });
    const saldo = si >= 0 ? parseMoney(c[si] ?? '') : null;
    if (saldo !== null) balances.push({ amount, saldo });
  }
  let openingBalance: number | null = null, closingBalance: number | null = null;
  if (balances.length === rows.length && rows.length) {
    const newestFirst = rows[0].date >= rows[rows.length - 1].date;
    const oldest = newestFirst ? balances[balances.length - 1] : balances[0];
    openingBalance = oldest.saldo - oldest.amount;
    closingBalance = (newestFirst ? balances[0] : balances[balances.length - 1]).saldo;
  }
  return { rows, errors, openingBalance, closingBalance };
}
