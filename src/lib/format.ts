import type { AccountType, Frequency, InvoiceStatus, TxType } from '../../shared/finance.ts';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlCompact = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
export const money = (cents: number) => brl.format(cents / 100);
export const moneyCompact = (cents: number) => brlCompact.format(cents / 100);
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits).replace('.', ',')}%`;

let dateFormat = 'dd/MM/yyyy';
export const setDateFormat = (f: string) => { dateFormat = f; };
export function fmtDate(iso: string) {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return dateFormat === 'yyyy-MM-dd' ? `${y}-${m}-${d}` : `${d}/${m}/${y}`;
}
export const fmtDayMonth = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
export const monthLabel = (key: string, long = false) => {
  const s = new Date(key + '-01T12:00:00').toLocaleDateString('pt-BR', long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const monthName = (key: string) => {
  const s = new Date(key + '-01T12:00:00').toLocaleDateString('pt-BR', { month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const ACCOUNT_TYPES: Record<AccountType, string> = {
  checking: 'Conta corrente', savings: 'Poupança', payment: 'Conta de pagamento', cash: 'Dinheiro', investment: 'Investimentos',
};
export const TX_TYPES: Record<TxType, string> = {
  income: 'Receita', expense: 'Despesa', transfer: 'Transferência', invoice_payment: 'Pagamento de fatura', refund: 'Estorno',
};
export const FREQUENCIES: Record<Frequency, string> = {
  weekly: 'Semanal', biweekly: 'Quinzenal', monthly: 'Mensal', yearly: 'Anual', custom: 'Personalizada',
};
export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: 'accent' | 'muted' | 'warn' | 'danger' | 'info' }> = {
  open: { label: 'Aberta', tone: 'info' },
  future: { label: 'Futura', tone: 'muted' },
  closed: { label: 'Fechada · aguardando pagamento', tone: 'warn' },
  paid: { label: 'Paga', tone: 'accent' },
  overdue: { label: 'Vencida', tone: 'danger' },
};

export function downloadFile(name: string, content: string | Blob, type = 'text/csv;charset=utf-8') {
  const blob = typeof content === 'string' ? new Blob(['﻿' + content], { type }) : content;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function toCSV(rows: (string | number | null | undefined)[][]) {
  return rows.map((r) => r.map((v) => {
    const s = v == null ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
}
export const csvMoney = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
