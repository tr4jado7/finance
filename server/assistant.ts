import { Router } from 'express';
import { z } from 'zod';
import { bad, getSetting } from './db.ts';
import { loadData } from './ledger.ts';
import { buildContext } from './assistant-context.ts';
import { todayISO } from '../shared/finance.ts';
import type { ParsedInvoice } from '../shared/invoicePdf.ts';

export const assistantRouter = Router();
let fetchImpl: typeof fetch = (...a) => fetch(...a);
export const setAssistantFetch = (f: typeof fetch) => { fetchImpl = f; };

export const DEFAULT_MODEL = 'openrouter/auto';
const COMMON = [
  'Você é um assistente dentro de um aplicativo pessoal de finanças.',
  'Responda em português do Brasil, de forma clara e direta.',
  'Pode explicar conceitos de finanças pessoais, mas não dê recomendação de investimento personalizada.',
  'Se o usuário colar dados sensíveis (senhas, números de cartão, CPF), avise que não é preciso e não os repita.',
];
const NO_DATA = 'Você NÃO tem acesso a nenhum dado do usuário (contas, transações, saldos): só ao que ele escrever aqui.';
const WITH_DATA = [
  'Abaixo estão os dados financeiros atuais do usuário, exportados do app. Use-os para responder perguntas sobre gastos, saldos, faturas e hábitos.',
  'Faça as contas com cuidado a partir desses números; não invente valores. Se algo não estiver nos dados (ex.: investimentos ou transações mais antigas), diga que não tem essa informação.',
].join(' ');

export function systemPrompt(): string {
  if (getSetting('assistant_share_data') !== '1') return [...COMMON, NO_DATA].join(' ');
  return `${[...COMMON, WITH_DATA].join(' ')}\n\n${buildContext(loadData(), todayISO())}`;
}

const chatSchema = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(8000) })).min(1).max(40),
});

async function openRouter(messages: { role: string; content: string }[]) {
  const key = getSetting('openrouter_api_key');
  if (!key) throw bad('Configure a chave da OpenRouter em Configurações → Conexões');
  let r: Response;
  try {
    r = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: getSetting('openrouter_model') || DEFAULT_MODEL, messages }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw bad('Não foi possível falar com a OpenRouter. Verifique sua internet.');
  }
  const body = await r.json().catch(() => ({})) as { choices?: { message?: { content?: string } }[]; error?: { message?: string }; model?: string };
  if (!r.ok || body.error) throw bad(`OpenRouter: ${body.error?.message ?? `erro ${r.status}`}`);
  const reply = body.choices?.[0]?.message?.content?.trim();
  if (!reply) throw bad('A OpenRouter não devolveu resposta. Tente de novo ou troque o modelo.');
  return { reply, model: body.model ?? null };
}

assistantRouter.post('/chat', async (req, res) => {
  const { messages } = chatSchema.parse(req.body);
  res.json(await openRouter([{ role: 'system', content: systemPrompt() }, ...messages]));
});

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const reais = z.number().nonnegative().max(10_000_000);
const aiInvoiceSchema = z.object({
  bank: z.string().trim().max(60).nullable().default(''),
  dueDate: iso,
  total: reais,
  closingDate: iso.nullable().default(null),
  creditLimit: reais.nullable().default(null),
  items: z.array(z.object({
    date: iso,
    description: z.string().trim().min(1).max(200),
    amount: reais.positive(),
    credit: z.boolean().default(false),
    payment: z.boolean().default(false),
    installment: z.object({ number: z.number().int().min(1), total: z.number().int().min(1) }).nullable().default(null),
  })).min(1).max(2000),
});

const INVOICE_PROMPT = [
  'Você lê o texto extraído de uma fatura de cartão de crédito brasileira e devolve SOMENTE um JSON, sem explicações nem markdown, neste formato:',
  '{"bank":"nome do banco","dueDate":"AAAA-MM-DD","total":1234.56,"closingDate":"AAAA-MM-DD ou null","creditLimit":5000.00 ou null,',
  '"items":[{"date":"AAAA-MM-DD","description":"texto da compra","amount":12.34,"credit":false,"payment":false,"installment":{"number":2,"total":6} ou null}]}',
  'Regras: valores em reais como número (sem R$, ponto decimal). amount sempre positivo.',
  'credit=true para créditos na fatura (estornos e pagamentos); payment=true só para pagamentos da fatura anterior.',
  'Liste TODAS as compras, de todos os cartões (titular e adicionais). Não inclua totais, juros, limites nem resumos como itens.',
  'Se a compra não tiver ano, use o ano coerente com o vencimento. Não invente nada que não esteja no texto.',
].join('\n');

export const redactInvoiceText = (text: string) => text
  .replace(/\d{3}\.\d{3}\.\d{3}-\d{2}/g, '[cpf]')
  .replace(/\d(?:[ .]?\d){9,}/g, '[número]');

export async function parseInvoiceWithAi(text: string): Promise<ParsedInvoice> {
  const { reply } = await openRouter([{ role: 'system', content: INVOICE_PROMPT }, { role: 'user', content: redactInvoiceText(text).slice(0, 60_000) }]);
  let raw: unknown;
  try { raw = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1)); }
  catch { throw bad('A IA não devolveu a fatura em um formato legível. Tente de novo ou troque o modelo.'); }
  const parsed = aiInvoiceSchema.safeParse(raw);
  if (!parsed.success) throw bad('A IA devolveu a fatura incompleta. Tente de novo ou troque o modelo.');
  const f = parsed.data;
  const cents = (v: number) => Math.round(v * 100);
  const items = f.items.map((i) => ({ ...i, amount: cents(i.amount), payment: i.credit && i.payment }));
  const total = cents(f.total);
  const net = items.reduce((s, i) => s + (i.credit ? (i.payment ? 0 : -i.amount) : i.amount), 0);
  return {
    ai: true, bank: f.bank || 'do cartão', dueDate: f.dueDate, invoiceKey: f.dueDate.slice(0, 7), total, charges: null, prepaid: null,
    closingDay: f.closingDate ? Number(f.closingDate.slice(8, 10)) : null, dueDay: Number(f.dueDate.slice(8, 10)),
    closingDate: f.closingDate, creditLimit: f.creditLimit === null ? null : cents(f.creditLimit), usedAtClosing: null,
    items, totalMatches: net === total,
  };
}
