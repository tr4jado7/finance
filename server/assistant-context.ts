import {
  accountBalances, addMonthsKey, cardInvoices, cardUsage, monthEnd, monthKey, othersShare, ownAmount, summarize, addDays,
  type AppData,
} from '../shared/finance.ts';
import { displayName } from '../shared/merchant.ts';
import { peopleView } from '../shared/people.ts';

const brl = (c: number) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const TYPE: Record<string, string> = { income: 'receita', expense: 'despesa', transfer: 'transferência', invoice_payment: 'pagamento de fatura', refund: 'estorno' };
const STATUS: Record<string, string> = { open: 'aberta', future: 'futura', closed: 'fechada', paid: 'paga', overdue: 'vencida' };
const TX_DAYS = 90;
const TX_MAX = 400;

export function buildContext(data: AppData, today: string): string {
  const cat = new Map(data.categories.map((c) => [c.id, c.name]));
  const acc = new Map(data.accounts.map((a) => [a.id, a.name]));
  const card = new Map(data.cards.map((c) => [c.id, c.name]));
  const shares = othersShare(data);
  const out: string[] = [`Hoje: ${today}. Valores em reais.`];

  const bal = accountBalances(data, today);
  out.push('', '## Contas (saldo hoje)');
  for (const a of data.accounts) out.push(`- ${a.name} (${a.institution || a.type}): ${brl(bal.get(a.id) ?? 0)}`);

  out.push('', '## Cartões de crédito');
  for (const c of data.cards) {
    const inv = cardInvoices(c, data, today);
    const u = cardUsage(c, data, inv);
    out.push(`- ${c.name}: limite ${brl(c.credit_limit)}, usado ${brl(u.used)}, disponível ${brl(u.available)}; fecha dia ${c.closing_day}, vence dia ${c.due_day}`);
    const from = addMonthsKey(monthKey(today), -1), to = addMonthsKey(monthKey(today), 3);
    for (const i of inv.filter((i) => i.status === 'overdue' || (i.key >= from && i.key <= to)))
      out.push(`  - fatura ${i.key}: ${STATUS[i.status]}, total ${brl(i.total)}, falta pagar ${brl(i.remaining)}, vence ${i.due}`);
    const later = inv.filter((i) => i.key > to).reduce((s, i) => s + i.remaining, 0);
    if (later) out.push(`  - parcelas em faturas depois de ${to}: ${brl(later)}`);
  }

  const month = monthKey(today);
  out.push('', '## Receitas e despesas por mês (só a sua parte)');
  for (let k = addMonthsKey(month, -11); k <= month; k = addMonthsKey(k, 1)) {
    const s = summarize(data, `${k}-01`, monthEnd(k));
    if (s.count) out.push(`- ${k}${k === month ? ' (até hoje)' : ''}: receitas ${brl(s.income)}, despesas ${brl(s.expense)}, saldo ${brl(s.net)}`);
  }

  for (const k of [addMonthsKey(month, -1), month]) {
    const s = summarize(data, `${k}-01`, monthEnd(k));
    const rows = [...s.byCategory].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!rows.length) continue;
    out.push('', `## Despesas por categoria em ${k}`);
    for (const [id, v] of rows) {
      const limit = data.categories.find((c) => c.id === id)?.monthly_limit;
      out.push(`- ${id ? cat.get(id) ?? '?' : 'Sem categoria'}: ${brl(v)}${k === month && limit ? ` (orçamento ${brl(limit)})` : ''}`);
    }
  }

  if (data.goals.length) {
    out.push('', '## Metas');
    for (const g of data.goals) {
      const saved = data.contributions.filter((c) => c.goal_id === g.id).reduce((s, c) => s + c.amount, 0);
      out.push(`- ${g.name}: guardado ${brl(saved)} de ${brl(g.target_amount)}${g.target_date ? `, prazo ${g.target_date}` : ''}`);
    }
  }

  const rec = data.recurring.filter((r) => r.active);
  if (rec.length) {
    out.push('', '## Recorrências ativas');
    for (const r of rec) out.push(`- ${r.name}: ${TYPE[r.type]} ${brl(r.amount)}, ${r.frequency}, próxima ${r.next_date}`);
  }

  const people = peopleView(data, today).filter((p) => p.balance || p.upcoming);
  if (people.length) {
    out.push('', '## Pessoas que te devem');
    for (const p of people) out.push(`- ${p.person.name}: deve ${brl(p.balance)}${p.upcoming ? ` (+ ${brl(p.upcoming)} em faturas de cartão que ainda vão vencer)` : ''}`);
  }

  const since = addDays(today, -TX_DAYS);
  const txs = data.transactions.filter((t) => t.date >= since && t.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  out.push('', `## Transações dos últimos ${TX_DAYS} dias (data | nome | tipo | valor | categoria | conta/cartão)${txs.length > TX_MAX ? ` — só as ${TX_MAX} mais recentes de ${txs.length}` : ''}`);
  for (const t of txs.slice(0, TX_MAX)) {
    const share = shares.get(t.id);
    const value = !share ? brl(t.amount) : `${brl(ownAmount(t, shares))} (total ${brl(t.amount)}, ${brl(share)} ${t.type === 'income' ? 'é pagamento de volta de quem te devia' : 'é de outras pessoas'})`;
    const where = t.card_id ? `cartão ${card.get(t.card_id) ?? '?'}${t.installments > 1 ? ` em ${t.installments}x` : ''}`
      : [acc.get(t.account_id ?? -1), t.to_account_id ? `→ ${acc.get(t.to_account_id)}` : ''].filter(Boolean).join(' ');
    out.push(`${t.date} | ${(t.display_name || displayName(t.description)).slice(0, 80)} | ${TYPE[t.type]} | ${value} | ${t.category_id ? cat.get(t.category_id) ?? '' : ''} | ${where}`);
  }
  return out.join('\n');
}
