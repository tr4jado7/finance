import { parseMoney } from './finance.ts';

export interface InvoiceItem {
  date: string; description: string; amount: number;
  credit: boolean;
  payment: boolean;
  installment: { number: number; total: number } | null;
}
export interface ParsedInvoice {
  bank: string; dueDate: string; invoiceKey: string;
  total: number;
  charges: number | null;
  prepaid: number | null;
  closingDay: number | null; dueDay: number;
  closingDate: string | null;
  creditLimit: number | null; usedAtClosing: number | null;
  items: InvoiceItem[];
  totalMatches: boolean;
  ai?: boolean;
}

const MONTHS: Record<string, string> = { jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06', jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12' };
const brDate = (s: string) => { const [d, m, y] = s.split('/'); return `${y}-${m}-${d}`; };
const ITEM = /^(\d{2}) de ([a-zç]{3})\.? (\d{4}) (.+?) (\+ )?R\$ ([\d.]+,\d{2})$/i;

export function parseInvoicePdfText(text: string): ParsedInvoice {
  if (!/inter/i.test(text) || !/Despesas da fatura/i.test(text)) throw new Error('Formato de fatura não reconhecido. Por enquanto só faturas em PDF do Inter são suportadas.');
  const due = text.match(/Data de Vencimento\s+(\d{2}\/\d{2}\/\d{4})/i) ?? text.match(/\d{4}\*{4}\d{4} (\d{2}\/\d{2}\/\d{4}) R\$/);
  const total = text.match(/Total da sua fatura\s+R\$ ([\d.]+,\d{2})/i) ?? text.match(/Fatura atual R\$ ([\d.]+,\d{2})/i);
  if (!due || !total) throw new Error('Não encontrei o vencimento ou o total da fatura no PDF.');
  const dueDate = brDate(due[1]);
  const corte = text.match(/Data de corte:\s*(\d{2})\/\d{2}\/\d{4}/i);
  const doc = text.match(/DATA DOCUMENTO\s+(\d{2}\/\d{2}\/\d{4})/i);

  const items: InvoiceItem[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.trim().match(ITEM);
    const month = m && MONTHS[m[2].toLowerCase()];
    if (!m || !month) continue;
    let desc = m[4].replace(/\s+-$/, '').trim();
    const p = desc.match(/\s*\(Parcela (\d+) de (\d+)\)/i);
    if (p) desc = desc.replace(p[0], '').trim();
    const credit = !!m[5];
    items.push({
      date: `${m[3]}-${month}-${m[1]}`, description: desc.slice(0, 200), amount: parseMoney(m[6])!,
      credit, payment: credit && /pagamento|pagto|deb(ito|\.)? ?aut/i.test(desc),
      installment: p ? { number: Number(p[1]), total: Number(p[2]) } : null,
    });
  }
  const printed = parseMoney(total[1])!;
  const money = (re: RegExp) => { const m = text.match(re); return m ? parseMoney(m[1]) : null; };
  const charges = money(/Despesas do m[êe]s R\$ ([\d.]+,\d{2})/i);
  const prepaid = money(/Valor antecipado R\$ ([\d.]+,\d{2})/i);
  const debits = items.reduce((s, i) => s + (i.credit ? 0 : i.amount), 0);
  const net = debits - items.reduce((s, i) => s + (i.credit && !i.payment ? i.amount : 0), 0);
  return {
    bank: 'Inter', dueDate, invoiceKey: dueDate.slice(0, 7), total: printed, charges, prepaid,
    closingDay: corte ? Number(corte[1]) : null, dueDay: Number(dueDate.slice(8, 10)),
    closingDate: doc ? brDate(doc[1]) : null,
    creditLimit: money(/Limite de cr[ée]dito total:?\s+R\$ ([\d.]+,\d{2})/i),
    usedAtClosing: money(/Utilizado:\s+R\$ ([\d.]+,\d{2})/i),
    items, totalMatches: charges !== null ? debits === charges : net === printed,
  };
}
