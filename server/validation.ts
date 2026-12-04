import { z } from 'zod';

const id = z.number().int().positive();
const optId = id.nullable().default(null);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');
const cents = z.number().int('Valor inválido').positive('Informe um valor maior que zero').max(1e13, 'Valor muito alto');
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida');
const flag = z.union([z.boolean(), z.number()]).transform((v) => (v ? 1 : 0));
const name = (label: string) => z.string().trim().min(1, `Informe ${label}`).max(120);

export const accountSchema = z.object({
  name: name('o nome da conta'),
  institution: z.string().trim().max(120).default(''),
  type: z.enum(['checking', 'savings', 'payment', 'cash', 'investment']),
  currency: z.string().length(3).default('BRL'),
  initial_balance: z.number().int().default(0),
  color: color.default('#22c55e'),
});

export const cardSchema = z.object({
  name: name('o nome do cartão'),
  issuer: z.string().trim().max(120).default(''),
  brand: z.string().trim().max(40).default(''),
  last4: z.string().regex(/^\d{4}$/, 'Use exatamente 4 dígitos').nullable().default(null),
  credit_limit: z.number().int().min(0, 'Limite inválido'),
  closing_day: z.number().int().min(1).max(31),
  due_day: z.number().int().min(1).max(31),
  pay_account_id: optId,
  color: color.default('#7c3aed'),
  is_primary: flag.default(0),
});

export const personSchema = z.object({
  name: name('o nome da pessoa'),
  aliases: z.string().max(2000).transform((s) => s.split('\n').map((a) => a.trim()).filter(Boolean).join('\n')).default(''),
});
export const personLinksSchema = z.object({
  items: z.array(z.object({ person_id: id, amount: cents })).max(50),
});

export const categorySchema = z.object({
  name: name('o nome da categoria'),
  kind: z.enum(['income', 'expense']),
  icon: z.string().max(40).default('tag'),
  color: color.default('#64748b'),
  monthly_limit: cents.nullable().default(null),
});

export const txSchema = z.object({
  type: z.enum(['income', 'expense', 'transfer', 'invoice_payment', 'refund']),
  description: z.string().trim().min(1, 'Informe a descrição').max(200),
  amount: cents,
  date: isoDate,
  category_id: optId,
  account_id: optId,
  to_account_id: optId,
  card_id: optId,
  installments: z.number().int().min(1, 'Parcelas inválidas').max(72, 'Máximo de 72 parcelas').default(1),
  invoice_key: z.string().regex(/^\d{4}-\d{2}$/).nullable().default(null),
  refund_of: optId,
  notes: z.string().max(2000).default(''),
  display_name: z.string().trim().max(120).transform((s) => s.replace(/\s+/g, ' ') || null).nullable().default(null),
  apply_to: z.enum(['description', 'display_name']).nullable().default(null),
});
export type TxInput = z.infer<typeof txSchema>;

export const recurringSchema = z.object({
  name: name('o nome'),
  type: z.enum(['income', 'expense']),
  amount: cents,
  category_id: optId,
  account_id: optId,
  card_id: optId,
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'yearly', 'custom']),
  interval_days: z.number().int().min(1).max(3650).nullable().default(null),
  start_date: isoDate,
  next_date: isoDate.nullable().default(null),
  end_date: isoDate.nullable().default(null),
  active: flag.default(1),
});

export const goalSchema = z.object({
  name: name('o nome da meta'),
  target_amount: cents,
  start_date: isoDate,
  target_date: isoDate.nullable().default(null),
  account_id: optId,
  description: z.string().max(1000).default(''),
  color: color.default('#22c55e'),
  icon: z.string().max(40).default('target'),
});

export const contributionSchema = z.object({
  amount: z.number().int().refine((v) => v !== 0, 'Informe um valor'),
  date: isoDate,
  note: z.string().max(300).default(''),
});

export const importSchema = z.object({
  account_id: optId,
  card_id: optId,
  rows: z.array(z.object({
    date: isoDate, description: z.string().trim().min(1).max(200), amount: z.number().int(),
    transfer_account_id: id.optional(),
    pay_card_id: id.optional(),
  })).max(20000),
});

export const invoiceImportSchema = z.object({
  card_id: id,
  invoice_key: z.string().regex(/^\d{4}-\d{2}$/),
  closing_date: isoDate.nullable().optional(),
  due_date: isoDate.nullable().optional(),
  credit_limit: z.number().int().min(0).nullable().optional(),
  used_at_closing: z.number().int().min(0).nullable().optional(),
  items: z.array(z.object({
    date: isoDate, description: z.string().trim().min(1).max(200), amount: cents,
    installment: z.object({ number: z.number().int().min(1), total: z.number().int().min(1).max(72) }).nullable(),
    credit: z.boolean().default(false),
  })).max(2000),
});

export const settingsSchema = z.object({
  theme: z.enum(['dark', 'light']),
  date_format: z.enum(['dd/MM/yyyy', 'yyyy-MM-dd']),
  hide_values: z.enum(['0', '1']),
  overall_budget: z.string().regex(/^\d*$/),
  notify_budget: z.enum(['0', '1']),
  notify_invoices: z.enum(['0', '1']),
  notify_backup: z.enum(['0', '1']),
  auto_update: z.enum(['0', '1']),
  quotes_enabled: z.enum(['0', '1']),
  quotes_auto: z.enum(['0', '1']),
  brapi_token: z.string().trim().max(200),
  openrouter_api_key: z.string().trim().max(300),
  openrouter_model: z.string().trim().max(120).regex(/^[\w.\-/:]*$/, 'Use o ID do modelo, como openai/gpt-4o-mini'),
  assistant_share_data: z.enum(['0', '1']),
  recurring_dismissed: z.string().max(100000).refine((s) => { try { return Array.isArray(JSON.parse(s)); } catch { return false; } }, 'Lista inválida'),
}).partial();
