CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  institution TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('checking','savings','payment','cash','investment')),
  currency TEXT NOT NULL DEFAULT 'BRL',
  initial_balance INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#22c55e',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#64748b',
  monthly_limit INTEGER CHECK (monthly_limit IS NULL OR monthly_limit > 0),
  UNIQUE (name, kind)
);
CREATE TABLE credit_cards (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  issuer TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT '',
  last4 TEXT,
  credit_limit INTEGER NOT NULL CHECK (credit_limit >= 0),
  closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  pay_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  color TEXT NOT NULL DEFAULT '#7c3aed',
  is_primary INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE recurring_transactions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income','expense')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  account_id INTEGER REFERENCES accounts(id) ON DELETE CASCADE,
  card_id INTEGER REFERENCES credit_cards(id) ON DELETE CASCADE,
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly','biweekly','monthly','yearly','custom')),
  interval_days INTEGER,
  start_date TEXT NOT NULL,
  next_date TEXT NOT NULL,
  end_date TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 0,
  CHECK ((account_id IS NULL) <> (card_id IS NULL))
);
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('income','expense','transfer','invoice_payment','refund')),
  description TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  date TEXT NOT NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  account_id INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id INTEGER REFERENCES accounts(id) ON DELETE RESTRICT,
  card_id INTEGER REFERENCES credit_cards(id) ON DELETE RESTRICT,
  installments INTEGER NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 72),
  invoice_key TEXT,
  refund_of INTEGER REFERENCES transactions(id) ON DELETE CASCADE,
  recurring_id INTEGER REFERENCES recurring_transactions(id) ON DELETE SET NULL,
  recurring_date TEXT,
  external_id TEXT UNIQUE,
  notes TEXT NOT NULL DEFAULT '',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
, first_invoice_key TEXT, invoice_keys TEXT, installment_amounts TEXT, category_source TEXT, display_name TEXT);
CREATE TABLE credit_card_installments (
  id INTEGER PRIMARY KEY,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  card_id INTEGER NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  total INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  invoice_key TEXT NOT NULL
);
CREATE TABLE financial_goals (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  target_amount INTEGER NOT NULL CHECK (target_amount > 0),
  start_date TEXT NOT NULL,
  target_date TEXT,
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#22c55e',
  icon TEXT NOT NULL DEFAULT 'target',
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE goal_contributions (
  id INTEGER PRIMARY KEY,
  goal_id INTEGER NOT NULL REFERENCES financial_goals(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount <> 0),
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE bank_connections (
  id INTEGER PRIMARY KEY,
  provider TEXT NOT NULL,
  institution TEXT NOT NULL,
  consent_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending','active','expired','revoked','error')),
  consent_expires_at TEXT,
  last_sync_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE credit_card_invoices (
  card_id INTEGER NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
  invoice_key TEXT NOT NULL,
  closing_date TEXT,
  due_date TEXT, credit_limit INTEGER, used_at_closing INTEGER, marked_paid_at TEXT, bank_total INTEGER,
  PRIMARY KEY (card_id, invoice_key)
);
CREATE TABLE investment_classes (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  grp TEXT NOT NULL CHECK (grp IN ('fixed','variable','other')),
  color TEXT NOT NULL
);
CREATE TABLE investment_institutions (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE investments (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  ticker TEXT NOT NULL DEFAULT '',
  class_id INTEGER NOT NULL REFERENCES investment_classes(id),
  institution_id INTEGER REFERENCES investment_institutions(id) ON DELETE SET NULL,
  issuer TEXT NOT NULL DEFAULT '',
  rate_type TEXT CHECK (rate_type IS NULL OR rate_type IN ('pos','pre','hibrido')),
  cdi_pct REAL,
  fixed_rate REAL,
  index_name TEXT,
  maturity_date TEXT,
  liquidity TEXT NOT NULL DEFAULT '',
  grace_date TEXT,
  start_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE investment_transactions (
  id INTEGER PRIMARY KEY,
  investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('buy','sell','contribution','withdrawal','reinvest','transfer_in','transfer_out')),
  date TEXT NOT NULL,
  quantity REAL,
  unit_price REAL,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  fees INTEGER NOT NULL DEFAULT 0 CHECK (fees >= 0),
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  bank_tx_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  transfer_group TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE investment_prices (
  id INTEGER PRIMARY KEY,
  investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  unit_price REAL,
  value INTEGER,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  CHECK (unit_price IS NOT NULL OR value IS NOT NULL)
);
CREATE TABLE investment_income (
  id INTEGER PRIMARY KEY,
  investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('dividend','fii','jcp','coupon','interest','fund','other')),
  date TEXT NOT NULL,
  gross INTEGER NOT NULL CHECK (gross >= 0),
  tax INTEGER NOT NULL DEFAULT 0 CHECK (tax >= 0),
  status TEXT NOT NULL CHECK (status IN ('expected','received')),
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  bank_tx_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE investment_events (
  id INTEGER PRIMARY KEY,
  investment_id INTEGER REFERENCES investments(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  amount INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE investment_benchmarks (
  code TEXT NOT NULL CHECK (code IN ('CDI','IPCA','IBOV')),
  month TEXT NOT NULL,
  pct REAL NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (code, month)
);
CREATE TABLE tax_years (
  year INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'em_preparacao' CHECK (status IN ('em_preparacao','entregue','retificada')),
  receipt TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE tax_rules (
  year INTEGER PRIMARY KEY,
  config TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('validada','pendente')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE tax_dependents (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  name TEXT NOT NULL, cpf TEXT NOT NULL DEFAULT '', relationship TEXT NOT NULL DEFAULT '', birth_date TEXT, notes TEXT NOT NULL DEFAULT '',
  origin TEXT, origin_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tax_income (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  category TEXT NOT NULL, description TEXT NOT NULL, payer TEXT NOT NULL DEFAULT '', payer_doc TEXT NOT NULL DEFAULT '',
  gross INTEGER NOT NULL DEFAULT 0, tax_withheld INTEGER NOT NULL DEFAULT 0, date TEXT,
  months TEXT,
  reviewed INTEGER NOT NULL DEFAULT 1, notes TEXT NOT NULL DEFAULT '',
  origin TEXT, origin_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tax_deductions (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  category TEXT NOT NULL, description TEXT NOT NULL, beneficiary TEXT NOT NULL DEFAULT '', provider TEXT NOT NULL DEFAULT '', provider_doc TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0, date TEXT, payment_method TEXT NOT NULL DEFAULT '',
  reviewed INTEGER NOT NULL DEFAULT 1, notes TEXT NOT NULL DEFAULT '',
  origin TEXT, origin_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tax_assets (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  category TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', description TEXT NOT NULL, location TEXT NOT NULL DEFAULT '', doc TEXT NOT NULL DEFAULT '',
  acquisition_date TEXT, acquisition_value INTEGER, prev_value INTEGER, curr_value INTEGER,
  acquisition_form TEXT NOT NULL DEFAULT '', disposal TEXT CHECK (disposal IN ('vendido','baixado')),
  notes TEXT NOT NULL DEFAULT '',
  origin TEXT, origin_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tax_liabilities (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  category TEXT NOT NULL, creditor TEXT NOT NULL DEFAULT '', doc TEXT NOT NULL DEFAULT '', description TEXT NOT NULL,
  contract_date TEXT, original_value INTEGER, prev_balance INTEGER, curr_balance INTEGER, payments INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  origin TEXT, origin_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tax_capital_gains (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  category TEXT NOT NULL, description TEXT NOT NULL,
  acquisition_date TEXT, sale_date TEXT NOT NULL, cost INTEGER, sale_value INTEGER NOT NULL, fees INTEGER NOT NULL DEFAULT 0,
  tax_paid INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL DEFAULT '',
  origin TEXT, origin_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tax_documents (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  kind TEXT NOT NULL, name TEXT NOT NULL,
  link_type TEXT CHECK (link_type IN ('income','deduction','asset','liability','gain')), link_id INTEGER,
  file_name TEXT, mime TEXT, size INTEGER, data BLOB,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE tax_calculations (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  model TEXT NOT NULL, result TEXT NOT NULL, rules_status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE tax_import_logs (
  id INTEGER PRIMARY KEY, year INTEGER NOT NULL,
  source TEXT NOT NULL, created INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0, details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')), updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE pluggy_accounts (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  subtype TEXT,
  number TEXT,
  balance INTEGER,
  credit_limit INTEGER,
  local_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  local_card_id INTEGER REFERENCES credit_cards(id) ON DELETE SET NULL,
  invest_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  pay_card_id INTEGER REFERENCES credit_cards(id) ON DELETE SET NULL,
  start_date TEXT,
  fix_balance INTEGER NOT NULL DEFAULT 0,
  last_sync_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE pluggy_seen (
  key TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  result TEXT NOT NULL,
  seen_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE category_rules (
  id INTEGER PRIMARY KEY,
  pattern TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('income','expense')),
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE (kind, pattern)
);
CREATE TABLE merchant_aliases (
  merchant_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE people (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  is_demo INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE person_links (
  id INTEGER PRIMARY KEY,
  person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  UNIQUE (person_id, transaction_id)
);
CREATE INDEX ix_tx_date ON transactions(date);
CREATE INDEX ix_tx_account ON transactions(account_id);
CREATE INDEX ix_tx_card ON transactions(card_id);
CREATE UNIQUE INDEX ux_tx_recurring ON transactions(recurring_id, recurring_date) WHERE recurring_id IS NOT NULL;
CREATE INDEX ix_inst_card_invoice ON credit_card_installments(card_id, invoice_key);
CREATE INDEX ix_inst_tx ON credit_card_installments(transaction_id);
CREATE INDEX ix_inv_class ON investments(class_id);
CREATE INDEX ix_invtx_inv ON investment_transactions(investment_id, date);
CREATE INDEX ix_invprice_inv ON investment_prices(investment_id, date);
CREATE INDEX ix_invinc_inv ON investment_income(investment_id, date);
CREATE INDEX tax_income_year ON tax_income(year);
CREATE INDEX tax_deductions_year ON tax_deductions(year);
CREATE INDEX tax_assets_year ON tax_assets(year);
CREATE INDEX tax_liabilities_year ON tax_liabilities(year);
CREATE INDEX tax_gains_year ON tax_capital_gains(year);
CREATE INDEX tax_documents_year ON tax_documents(year);
CREATE UNIQUE INDEX tax_income_origin ON tax_income(year, origin, origin_ref) WHERE origin_ref IS NOT NULL;
CREATE UNIQUE INDEX tax_deductions_origin ON tax_deductions(year, origin, origin_ref) WHERE origin_ref IS NOT NULL;
CREATE UNIQUE INDEX tax_assets_origin ON tax_assets(year, origin, origin_ref) WHERE origin_ref IS NOT NULL;
CREATE UNIQUE INDEX tax_liabilities_origin ON tax_liabilities(year, origin, origin_ref) WHERE origin_ref IS NOT NULL;
CREATE UNIQUE INDEX tax_gains_origin ON tax_capital_gains(year, origin, origin_ref) WHERE origin_ref IS NOT NULL;
CREATE UNIQUE INDEX tax_dependents_origin ON tax_dependents(year, origin, origin_ref) WHERE origin_ref IS NOT NULL;
CREATE INDEX pluggy_seen_account ON pluggy_seen(account_id);
CREATE INDEX idx_person_links_tx ON person_links (transaction_id);

INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (1, 'Delivery', 'expense', 'bike', '#fb923c', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (2, 'Restaurantes e bares', 'expense', 'utensils', '#ea580c', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (3, 'Padaria e café', 'expense', 'coffee', '#a16207', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (4, 'Hortifruti e açougue', 'expense', 'store', '#65a30d', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (5, 'Transporte por app', 'expense', 'smartphone', '#2563eb', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (6, 'Transporte público', 'expense', 'bus', '#60a5fa', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (7, 'Estacionamento e pedágio', 'expense', 'car', '#1d4ed8', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (8, 'Aluguel de carro', 'expense', 'car', '#0284c7', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (9, 'Manutenção do veículo', 'expense', 'wrench', '#475569', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (10, 'Farmácia', 'expense', 'heart-pulse', '#f43f5e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (11, 'Consultas e exames', 'expense', 'heart-pulse', '#dc2626', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (12, 'Academia e esportes', 'expense', 'dumbbell', '#10b981', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (13, 'Beleza e cuidados pessoais', 'expense', 'shopping-bag', '#f472b6', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (14, 'Streaming', 'expense', 'film', '#a855f7', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (15, 'Apps e software', 'expense', 'laptop', '#7c3aed', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (16, 'Jogos', 'expense', 'gamepad-2', '#16a34a', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (17, 'Cinema e eventos', 'expense', 'music', '#22c55e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (18, 'Hospedagem', 'expense', 'home', '#0891b2', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (19, 'Passagens', 'expense', 'plane', '#06b6d4', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (20, 'Roupas e calçados', 'expense', 'shirt', '#ec4899', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (21, 'Eletrônicos', 'expense', 'smartphone', '#db2777', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (22, 'Casa e decoração', 'expense', 'home', '#8b5cf6', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (23, 'Presentes', 'expense', 'gift', '#e11d48', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (24, 'Energia elétrica', 'expense', 'zap', '#eab308', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (25, 'Água e gás', 'expense', 'receipt', '#0ea5e9', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (26, 'Celular e internet', 'expense', 'wifi', '#6366f1', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (27, 'Seguros', 'expense', 'shield', '#64748b', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (28, 'Tarifas bancárias', 'expense', 'landmark', '#94a3b8', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (29, 'Juros, IOF e encargos', 'expense', 'trending-up', '#ef4444', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (30, 'DAS / MEI', 'expense', 'briefcase', '#78716c', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (31, 'Livros e cursos', 'expense', 'book', '#14b8a6', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (32, 'Doações', 'expense', 'gift', '#be123c', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (33, 'Família e amigos', 'expense', 'wallet', '#a8a29e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (34, 'Entregas por aplicativo', 'income', 'bike', '#f97316', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (35, 'Cashback', 'income', 'piggy-bank', '#22c55e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (36, 'Família e amigos', 'income', 'wallet', '#a8a29e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (37, 'Presentes recebidos', 'income', 'gift', '#e11d48', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (38, 'Pix enviado', 'expense', 'smartphone', '#14b8a6', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (39, 'TED/DOC enviado', 'expense', 'landmark', '#0f766e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (40, 'Transferência entre minhas contas', 'expense', 'repeat', '#64748b', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (41, 'Saque', 'expense', 'wallet', '#a3a3a3', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (42, 'Boletos', 'expense', 'receipt', '#78716c', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (43, 'Pix recebido', 'income', 'smartphone', '#14b8a6', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (44, 'TED/DOC recebido', 'income', 'landmark', '#0f766e', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (45, 'Transferência entre minhas contas', 'income', 'repeat', '#64748b', NULL);
INSERT INTO "categories" ("id", "name", "kind", "icon", "color", "monthly_limit") VALUES (46, 'Depósito', 'income', 'piggy-bank', '#a3a3a3', NULL);

INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (1, 'cdb', 'CDB', 'fixed', '#22c55e');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (2, 'rdb', 'RDB', 'fixed', '#16a34a');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (3, 'lci', 'LCI', 'fixed', '#10b981');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (4, 'lca', 'LCA', 'fixed', '#14b8a6');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (5, 'tesouro_selic', 'Tesouro Selic', 'fixed', '#0ea5e9');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (6, 'tesouro_ipca', 'Tesouro IPCA+', 'fixed', '#38bdf8');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (7, 'tesouro_pre', 'Tesouro Prefixado', 'fixed', '#0284c7');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (8, 'debenture', 'Debêntures', 'fixed', '#65a30d');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (9, 'lc', 'LC', 'fixed', '#4ade80');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (10, 'rf_outros', 'Outros (renda fixa)', 'fixed', '#84cc16');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (11, 'acao', 'Ações brasileiras', 'variable', '#8b5cf6');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (12, 'etf', 'ETFs', 'variable', '#a855f7');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (13, 'fii', 'FIIs', 'variable', '#f97316');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (14, 'bdr', 'BDRs', 'variable', '#ec4899');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (15, 'acao_int', 'Ações internacionais', 'variable', '#6366f1');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (16, 'etf_int', 'ETFs internacionais', 'variable', '#c084fc');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (17, 'fundo', 'Fundos de investimento', 'other', '#eab308');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (18, 'previdencia', 'Previdência privada', 'other', '#f59e0b');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (19, 'cripto', 'Criptomoedas', 'other', '#f43f5e');
INSERT INTO "investment_classes" ("id", "key", "name", "grp", "color") VALUES (20, 'outros', 'Outros ativos', 'other', '#64748b');

INSERT INTO "tax_rules" ("year", "config", "source", "source_url", "status", "notes", "created_at", "updated_at") VALUES (2023, '{"brackets":[{"upTo":2451192,"rate":0,"deduct":0},{"upTo":3391980,"rate":7.5,"deduct":183839},{"upTo":4501260,"rate":15,"deduct":438238},{"upTo":5597616,"rate":22.5,"deduct":775832},{"upTo":null,"rate":27.5,"deduct":1055713}],"simplified":{"rate":20,"cap":1675434},"deductions":{"dependent":227508,"educationPerPerson":356150,"pgblPct":12},"obligation":{"taxable":3063990,"exemptExclusive":20000000,"assets":80000000},"gains":{"acao":{"rate":15,"exemptMonthlySales":2000000,"pool":"comum"},"etf":{"rate":15,"pool":"comum"},"bdr":{"rate":15,"pool":"comum"},"fii":{"rate":20,"pool":"fii"},"cripto":{"rate":15,"exemptMonthlySales":3500000}}}', 'Receita Federal — tabela progressiva anual, DIRPF 2024', 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas', 'validada', 'Exercício 2024. Tabela anual combinando jan–abr (isenção R$ 1.903,98/mês) e mai–dez (R$ 2.112,00/mês).', '2026-12-04 16:40:20', '2026-12-04 16:40:20');
INSERT INTO "tax_rules" ("year", "config", "source", "source_url", "status", "notes", "created_at", "updated_at") VALUES (2024, '{"brackets":[{"upTo":2696320,"rate":0,"deduct":0},{"upTo":3391980,"rate":7.5,"deduct":202224},{"upTo":4501260,"rate":15,"deduct":456623},{"upTo":5597616,"rate":22.5,"deduct":794217},{"upTo":null,"rate":27.5,"deduct":1074098}],"simplified":{"rate":20,"cap":1675434},"deductions":{"dependent":227508,"educationPerPerson":356150,"pgblPct":12},"obligation":{"taxable":3388800,"exemptExclusive":20000000,"assets":80000000},"gains":{"acao":{"rate":15,"exemptMonthlySales":2000000,"pool":"comum"},"etf":{"rate":15,"pool":"comum"},"bdr":{"rate":15,"pool":"comum"},"fii":{"rate":20,"pool":"fii"},"cripto":{"rate":15,"exemptMonthlySales":3500000}}}', 'Receita Federal — tabela progressiva anual, DIRPF 2025', 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas', 'validada', 'Exercício 2025. Isenção mensal de R$ 2.259,20 a partir de fev/2024.', '2026-12-04 16:40:20', '2026-12-04 16:40:20');
INSERT INTO "tax_rules" ("year", "config", "source", "source_url", "status", "notes", "created_at", "updated_at") VALUES (2025, '{"brackets":[{"upTo":2846720,"rate":0,"deduct":0},{"upTo":3391980,"rate":7.5,"deduct":213504},{"upTo":4501260,"rate":15,"deduct":467903},{"upTo":5597616,"rate":22.5,"deduct":805497},{"upTo":null,"rate":27.5,"deduct":1085378}],"simplified":{"rate":20,"cap":1675434},"deductions":{"dependent":227508,"educationPerPerson":356150,"pgblPct":12},"obligation":{"taxable":3558400,"exemptExclusive":20000000,"assets":80000000},"gains":{"acao":{"rate":15,"exemptMonthlySales":2000000,"pool":"comum"},"etf":{"rate":15,"pool":"comum"},"bdr":{"rate":15,"pool":"comum"},"fii":{"rate":20,"pool":"fii"},"cripto":{"rate":15,"exemptMonthlySales":3500000}}}', 'Faixas: soma das tabelas mensais de 2025 (isenção R$ 2.259,20 em jan–abr e R$ 2.428,80 a partir de mai/2025, MP 1.294/2025)', 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas', 'pendente', 'Exercício 2026. Confirmar no programa da Receita: limite do desconto simplificado (há fontes com R$ 16.754,34 e com R$ 17.640,00) e limite de obrigatoriedade.', '2026-12-04 16:40:20', '2026-12-04 16:40:20');
INSERT INTO "tax_rules" ("year", "config", "source", "source_url", "status", "notes", "created_at", "updated_at") VALUES (2026, '{"brackets":[{"upTo":2914560,"rate":0,"deduct":0},{"upTo":3391980,"rate":7.5,"deduct":218592},{"upTo":4501260,"rate":15,"deduct":472991},{"upTo":5597616,"rate":22.5,"deduct":810585},{"upTo":null,"rate":27.5,"deduct":1090466}],"simplified":{"rate":20,"cap":1764000},"deductions":{"dependent":227508,"educationPerPerson":356150,"pgblPct":12},"reduction":{"fullUpTo":6000000,"upTo":8820000,"a":842973,"b":0.095575},"obligation":{"taxable":3558400,"exemptExclusive":20000000,"assets":80000000},"gains":{"acao":{"rate":15,"exemptMonthlySales":2000000,"pool":"comum"},"etf":{"rate":15,"pool":"comum"},"bdr":{"rate":15,"pool":"comum"},"fii":{"rate":20,"pool":"fii"},"cripto":{"rate":15,"exemptMonthlySales":3500000}}}', 'Lei 15.270/2025 (redução anual: isento até R$ 60 mil; R$ 8.429,73 − 0,095575 × rendimentos até R$ 88,2 mil)', 'https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15270.htm', 'pendente', 'Exercício 2027. A Receita ainda não publicou o programa/tabela anual deste exercício: faixas, desconto simplificado e obrigatoriedade são provisórios. Dividendos acima de R$ 50 mil/mês por fonte passam a ter retenção de 10% (não calculado aqui).', '2026-12-04 16:40:20', '2026-12-04 16:40:20');
