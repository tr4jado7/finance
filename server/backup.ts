import { all, db, transaction, snapshot, setSetting, bad } from './db.ts';

const TABLES = ['accounts', 'categories', 'credit_cards', 'credit_card_invoices', 'recurring_transactions', 'transactions', 'credit_card_installments',
  'financial_goals', 'goal_contributions', 'bank_connections', 'app_settings',
  'investment_classes', 'investment_institutions', 'investments', 'investment_transactions', 'investment_prices',
  'investment_income', 'investment_events', 'investment_benchmarks',
  'tax_years', 'tax_rules', 'tax_dependents', 'tax_income', 'tax_deductions', 'tax_assets', 'tax_liabilities', 'tax_capital_gains',
  'tax_documents', 'tax_calculations', 'tax_import_logs', 'category_rules', 'merchant_aliases', 'people', 'person_links'] as const;
const OPTIONAL = ['credit_card_invoices', 'investment_classes', 'investment_institutions', 'investments', 'investment_transactions',
  'investment_prices', 'investment_income', 'investment_events', 'investment_benchmarks',
  'tax_years', 'tax_rules', 'tax_dependents', 'tax_income', 'tax_deductions', 'tax_assets', 'tax_liabilities', 'tax_capital_gains',
  'tax_documents', 'tax_calculations', 'tax_import_logs', 'category_rules', 'merchant_aliases', 'people', 'person_links'];
const B64 = 'base64:';
const encode = (row: Record<string, unknown>) => {
  for (const [k, v] of Object.entries(row)) if (v instanceof Uint8Array) row[k] = B64 + Buffer.from(v).toString('base64');
  return row;
};
const SKIP_SETTINGS = new Set(['password_hash', 'brapi_token', 'pluggy_client_secret', 'openrouter_api_key']);

export function exportBackup() {
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) tables[t] = all<Record<string, unknown>>(`SELECT * FROM ${t}`).map(encode);
  tables.app_settings = (tables.app_settings as { key: string }[]).filter((r) => !SKIP_SETTINGS.has(r.key));
  const exported_at = new Date().toISOString();
  setSetting('last_backup_at', exported_at);
  return { app: 'gestor-financeiro', version: 1, exported_at, tables };
}

const KEEP_ON_RESET = new Set(['categories', 'category_rules', 'app_settings', 'investment_classes', 'investment_benchmarks', 'tax_rules']);
const RESET_EXTRA = ['pluggy_seen', 'pluggy_accounts'];

export function resetUserData() {
  const safety = snapshot('before-reset');
  const removed: Record<string, number> = {};
  transaction(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const t of [...RESET_EXTRA, ...[...TABLES].reverse()]) if (!KEEP_ON_RESET.has(t)) removed[t] = Number(db.prepare(`DELETE FROM ${t}`).run().changes);
    setSetting('demo_active', '0');
  });
  return { safety, removed };
}

export function restoreBackup(body: unknown) {
  const b = body as { app?: string; tables?: Record<string, unknown> };
  if (b?.app !== 'gestor-financeiro' || typeof b.tables !== 'object' || !b.tables) throw bad('Arquivo de backup inválido');
  for (const t of OPTIONAL) b.tables[t] ??= t === 'investment_classes' ? all('SELECT * FROM investment_classes') : t === 'tax_rules' ? all('SELECT * FROM tax_rules') : [];
  for (const t of TABLES) if (!Array.isArray(b.tables[t])) throw bad(`Backup incompleto: falta a tabela ${t}`);
  const safety = snapshot('before-restore');
  transaction(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const t of [...TABLES].reverse()) {
      if (t === 'app_settings') db.prepare('DELETE FROM app_settings WHERE key NOT IN (?)').run('password_hash');
      else db.exec(`DELETE FROM ${t}`);
    }
    for (const t of TABLES) {
      const cols = new Set(all<{ name: string }>(`PRAGMA table_info(${t})`).map((c) => c.name));
      for (const row of b.tables![t] as Record<string, unknown>[]) {
        if (t === 'app_settings' && SKIP_SETTINGS.has(String(row.key))) continue;
        const keys = Object.keys(row).filter((k) => cols.has(k));
        const vals = keys.map((k) => row[k]);
        if (vals.some((v) => v !== null && !['string', 'number'].includes(typeof v))) throw bad(`Valor inválido na tabela ${t}`);
        const decoded = vals.map((v, i) => (t === 'tax_documents' && keys[i] === 'data' && typeof v === 'string' && v.startsWith(B64) ? Buffer.from(v.slice(B64.length), 'base64') : v));
        db.prepare(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...(decoded as (string | number | null | Buffer)[]));
      }
    }
  });
  return { safety };
}
