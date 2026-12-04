export type IncomeGroup = 'tributavel' | 'isento' | 'exclusivo' | 'pendente';
export const INCOME_GROUPS: Record<IncomeGroup, string> = {
  tributavel: 'Tributáveis', isento: 'Isentos e não tributáveis', exclusivo: 'Tributação exclusiva/definitiva', pendente: 'Sem classificação',
};
export const INCOME_CATS: Record<string, { label: string; group: IncomeGroup }> = {
  salario: { label: 'Salários', group: 'tributavel' },
  prolabore: { label: 'Pró-labore', group: 'tributavel' },
  aposentadoria: { label: 'Aposentadoria e pensão', group: 'tributavel' },
  aluguel: { label: 'Aluguéis recebidos', group: 'tributavel' },
  autonomo: { label: 'Trabalho autônomo', group: 'tributavel' },
  servicos: { label: 'Serviços prestados', group: 'tributavel' },
  pf: { label: 'Recebidos de pessoas físicas', group: 'tributavel' },
  exterior: { label: 'Recebidos do exterior', group: 'tributavel' },
  outros_trib: { label: 'Outros tributáveis', group: 'tributavel' },
  poupanca: { label: 'Poupança', group: 'isento' },
  dividendos: { label: 'Lucros e dividendos (conforme regras do ano)', group: 'isento' },
  rend_fii: { label: 'Rendimentos de FII (se atendidos os requisitos de isenção)', group: 'isento' },
  lci_lca: { label: 'LCI, LCA, CRI e CRA', group: 'isento' },
  indenizacao: { label: 'Indenizações', group: 'isento' },
  bolsa: { label: 'Bolsas e outros isentos por lei', group: 'isento' },
  outros_isento: { label: 'Outros isentos', group: 'isento' },
  aplicacoes: { label: 'Aplicações financeiras', group: 'exclusivo' },
  cdb: { label: 'CDB', group: 'exclusivo' },
  tesouro: { label: 'Tesouro Direto', group: 'exclusivo' },
  fundos: { label: 'Fundos de investimento', group: 'exclusivo' },
  jcp: { label: 'Juros sobre capital próprio', group: 'exclusivo' },
  outros_excl: { label: 'Outros (tributação exclusiva)', group: 'exclusivo' },
  nao_classificado: { label: 'Não classificado', group: 'pendente' },
};
export const incomeGroup = (cat: string): IncomeGroup => INCOME_CATS[cat]?.group ?? 'pendente';

export const DEDUCTION_CATS: Record<string, { label: string; hint: string }> = {
  medica: { label: 'Despesas médicas', hint: 'Médicos, hospitais, exames, psicólogos, fisioterapeutas. Remédios de farmácia não são dedutíveis. Sem limite.' },
  odonto: { label: 'Despesas odontológicas', hint: 'Dentistas e tratamentos odontológicos. Sem limite.' },
  plano_saude: { label: 'Plano de saúde', hint: 'Só a parte paga por você (não a do empregador). Sem limite.' },
  educacao: { label: 'Educação', hint: 'Ensino infantil, fundamental, médio, técnico e superior. Cursos livres, idiomas, material e transporte NÃO entram. Limite anual por pessoa.' },
  prev_oficial: { label: 'Previdência oficial (INSS)', hint: 'Contribuição ao INSS/regime próprio, normalmente no informe de rendimentos.' },
  pgbl: { label: 'Previdência privada PGBL', hint: 'Limite de 12% dos rendimentos tributáveis e exige contribuição à previdência oficial. VGBL não deduz.' },
  pensao: { label: 'Pensão alimentícia judicial/escritura', hint: 'Só se fixada por decisão judicial ou escritura pública.' },
  livro_caixa: { label: 'Livro-caixa', hint: 'Despesas da atividade autônoma; limitado aos rendimentos do trabalho não assalariado.' },
  outras: { label: 'Outras deduções permitidas', hint: 'Confira na Receita se a dedução existe e qual o limite.' },
  informativa: { label: 'Apenas informativa (não dedutível)', hint: 'Registrada para conferência; não entra no cálculo.' },
};

export const ASSET_CATS: Record<string, { label: string; codes: string[] }> = {
  imovel: { label: 'Imóveis', codes: ['01.11 Apartamento', '01.12 Casa', '01.13 Terreno', '01.99 Outros imóveis'] },
  veiculo: { label: 'Veículos', codes: ['02.01 Veículo automotor terrestre'] },
  conta: { label: 'Contas bancárias', codes: ['06.01 Depósito em conta corrente ou conta pagamento'] },
  poupanca: { label: 'Poupança', codes: ['04.01 Depósito em conta poupança'] },
  especie: { label: 'Dinheiro em espécie', codes: ['06.02 Dinheiro em espécie — moeda nacional', '06.03 Dinheiro em espécie — moeda estrangeira'] },
  aplicacao: { label: 'Aplicações financeiras', codes: ['04.02 Títulos sujeitos à tributação (Tesouro, CDB, RDB…)', '04.03 Títulos isentos (LCI, LCA, CRI, CRA…)', '04.99 Outras aplicações'] },
  acoes: { label: 'Ações', codes: ['03.01 Ações (inclusive listadas em bolsa)'] },
  etf: { label: 'ETFs', codes: ['07.09 Fundos de índice (ETF) — conferir'] },
  fii: { label: 'Fundos imobiliários', codes: ['07.03 Fundos imobiliários (FII)'] },
  fundos: { label: 'Fundos de investimento', codes: ['07.01 Fundos de investimento — conferir'] },
  cripto: { label: 'Criptomoedas', codes: ['08.01 Bitcoin', '08.02 Outras criptomoedas', '08.03 Stablecoins'] },
  participacao: { label: 'Participações societárias', codes: ['03.02 Quotas ou quinhões de capital'] },
  exterior: { label: 'Ativos no exterior', codes: ['03.01 Ações no exterior — conferir', '99.99 Outros — conferir'] },
  outros: { label: 'Outros bens e direitos', codes: ['99.99 Outros bens e direitos'] },
};
export const LIABILITY_CATS: Record<string, string> = {
  financiamento: 'Financiamento', emprestimo: 'Empréstimo', divida_bancaria: 'Dívida bancária', emprestimo_pf: 'Empréstimo de pessoa física', outras: 'Outras obrigações',
};
export const GAIN_CATS: Record<string, string> = {
  acao: 'Ações', etf: 'ETFs', fii: 'FIIs', bdr: 'BDRs', internacional: 'Ativos internacionais', cripto: 'Criptomoedas',
  imovel: 'Imóveis', veiculo: 'Veículos', outros: 'Outras operações',
};
export const DOC_KINDS: Record<string, string> = {
  informe_rend: 'Informe de rendimentos', medico: 'Comprovante médico', educacao: 'Comprovante educacional', informe_banco: 'Informe bancário',
  informe_inv: 'Informe de investimentos', imovel: 'Documento de imóvel', veiculo: 'Documento de veículo', pagamento: 'Comprovante de pagamento', outros: 'Outro documento',
};
export const NOT_VALIDATED = 'Regra tributária ainda não validada para este ano. Confira na Receita Federal.';

export interface Bracket { upTo: number | null; rate: number; deduct: number }
export interface GainRule { rate: number; exemptMonthlySales?: number; pool?: string }
export interface RuleConfig {
  brackets: Bracket[];
  simplified: { rate: number; cap: number };
  deductions: { dependent: number; educationPerPerson: number; pgblPct: number };
  reduction?: { fullUpTo: number; upTo: number; a: number; b: number };
  obligation?: { taxable: number; exemptExclusive: number; assets: number };
  gains?: Record<string, GainRule>;
}
export interface TaxRule { year: number; config: string; source: string; source_url: string; status: 'validada' | 'pendente'; notes: string; updated_at: string }
interface Base { id: number; year: number; origin: string | null; origin_ref: string | null; created_at: string; updated_at: string }
export interface TaxYear { year: number; status: 'em_preparacao' | 'entregue' | 'retificada'; receipt: string; notes: string }
export interface TaxDependent extends Base { name: string; cpf: string; relationship: string; birth_date: string | null; notes: string }
export interface TaxIncome extends Base { category: string; description: string; payer: string; payer_doc: string; gross: number; tax_withheld: number; date: string | null; months: string | null; reviewed: number; notes: string }
export interface TaxDeduction extends Base { category: string; description: string; beneficiary: string; provider: string; provider_doc: string; amount: number; date: string | null; payment_method: string; reviewed: number; notes: string }
export interface TaxAsset extends Base { category: string; code: string; description: string; location: string; doc: string; acquisition_date: string | null; acquisition_value: number | null; prev_value: number | null; curr_value: number | null; acquisition_form: string; disposal: 'vendido' | 'baixado' | null; notes: string }
export interface TaxLiability extends Base { category: string; creditor: string; doc: string; description: string; contract_date: string | null; original_value: number | null; prev_balance: number | null; curr_balance: number | null; payments: number; notes: string }
export interface TaxGain extends Base { category: string; description: string; acquisition_date: string | null; sale_date: string; cost: number | null; sale_value: number; fees: number; tax_paid: number; notes: string }
export interface TaxDocument { id: number; year: number; kind: string; name: string; link_type: 'income' | 'deduction' | 'asset' | 'liability' | 'gain' | null; link_id: number | null; file_name: string | null; mime: string | null; size: number | null; notes: string; created_at: string }
export interface TaxCalculation { id: number; year: number; model: string; result: string; rules_status: string; created_at: string }
export interface TaxImportLog { id: number; year: number; source: string; created: number; skipped: number; details: string; created_at: string }
export interface TaxData {
  years: TaxYear[]; rules: TaxRule[]; dependents: TaxDependent[]; income: TaxIncome[]; deductions: TaxDeduction[];
  assets: TaxAsset[]; liabilities: TaxLiability[]; gains: TaxGain[]; documents: TaxDocument[]; calculations: TaxCalculation[]; logs: TaxImportLog[];
}

export function parseRule(rule: TaxRule | undefined): RuleConfig | null {
  if (!rule) return null;
  try {
    const c = JSON.parse(rule.config) as RuleConfig;
    const ok = Array.isArray(c.brackets) && c.brackets.length > 0 && c.brackets.every((b) => typeof b.rate === 'number' && typeof b.deduct === 'number')
      && c.brackets[c.brackets.length - 1].upTo === null && typeof c.simplified?.cap === 'number' && typeof c.deductions?.dependent === 'number';
    return ok ? c : null;
  } catch { return null; }
}

export function progressiveTax(base: number, brackets: Bracket[]): number {
  if (base <= 0) return 0;
  const b = brackets.find((x) => x.upTo === null || base <= x.upTo)!;
  return Math.max(0, Math.round(base * b.rate / 100 - b.deduct));
}

export function reductionFor(taxableIncome: number, tax: number, r: RuleConfig['reduction']): number {
  if (!r || tax <= 0) return 0;
  if (taxableIncome <= r.fullUpTo) return tax;
  if (taxableIncome > r.upTo) return 0;
  return Math.min(tax, Math.max(0, Math.round(r.a - r.b * taxableIncome)));
}

export const forYear = <T extends { year: number }>(rows: T[], year: number) => rows.filter((r) => r.year === year);

export interface DeductionLine { key: string; label: string; informed: number; allowed: number; note: string }
export interface ModelResult { deductions: number; base: number; tax: number; reduction: number; due: number; withheld: number; balance: number }
export interface Calc {
  year: number; rule: TaxRule | null; cfg: RuleConfig | null; validated: boolean;
  taxable: number; exempt: number; exclusive: number; unclassified: number; withheld: number; exclusiveWithheld: number;
  deductionLines: DeductionLine[]; complete: ModelResult | null; simple: ModelResult | null; best: 'complete' | 'simple' | null;
  dependents: number;
}

export function calculate(data: TaxData, year: number): Calc {
  const rule = data.rules.find((r) => r.year === year) ?? null;
  const cfg = parseRule(rule ?? undefined);
  const income = forYear(data.income, year), deds = forYear(data.deductions, year), deps = forYear(data.dependents, year);
  const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
  const of = (g: IncomeGroup) => income.filter((i) => incomeGroup(i.category) === g);
  const taxable = sum(of('tributavel'), (i) => i.gross);
  const withheld = sum(of('tributavel'), (i) => i.tax_withheld);
  const out: Calc = {
    year, rule, cfg, validated: !!cfg && rule?.status === 'validada',
    taxable, exempt: sum(of('isento'), (i) => i.gross), exclusive: sum(of('exclusivo'), (i) => i.gross), unclassified: sum(of('pendente'), (i) => i.gross),
    withheld, exclusiveWithheld: sum(of('exclusivo'), (i) => i.tax_withheld),
    deductionLines: [], complete: null, simple: null, best: null, dependents: deps.length,
  };
  const by = (k: string) => deds.filter((d) => d.category === k);
  const total = (k: string) => sum(by(k), (d) => d.amount);
  const lines: DeductionLine[] = [];
  const line = (key: string, label: string, informed: number, allowed: number, note = '') => { if (informed || allowed) lines.push({ key, label, informed, allowed, note }); };
  const health = total('medica') + total('odonto') + total('plano_saude');
  line('saude', 'Saúde (médicas, odontológicas, plano)', health, health, 'sem limite');
  line('prev_oficial', DEDUCTION_CATS.prev_oficial.label, total('prev_oficial'), total('prev_oficial'));
  line('pensao', DEDUCTION_CATS.pensao.label, total('pensao'), total('pensao'));
  line('outras', DEDUCTION_CATS.outras.label, total('outras'), total('outras'), 'confira se é permitida');
  if (cfg) {
    const perPerson = new Map<string, number>();
    for (const d of by('educacao')) { const k = d.beneficiary.trim().toLowerCase() || 'titular'; perPerson.set(k, (perPerson.get(k) ?? 0) + d.amount); }
    const edu = [...perPerson.values()].reduce((s, v) => s + Math.min(v, cfg.deductions.educationPerPerson), 0);
    line('educacao', DEDUCTION_CATS.educacao.label, total('educacao'), edu, `limite por pessoa (${perPerson.size || 0} pessoa(s))`);
    const pgblCap = Math.round(taxable * cfg.deductions.pgblPct / 100);
    line('pgbl', DEDUCTION_CATS.pgbl.label, total('pgbl'), Math.min(total('pgbl'), pgblCap), `até ${cfg.deductions.pgblPct}% dos tributáveis`);
    const autonomo = sum(income.filter((i) => i.category === 'autonomo'), (i) => i.gross);
    line('livro_caixa', DEDUCTION_CATS.livro_caixa.label, total('livro_caixa'), Math.min(total('livro_caixa'), autonomo), 'limitado ao trabalho autônomo');
    line('dependentes', 'Dependentes', deps.length * cfg.deductions.dependent, deps.length * cfg.deductions.dependent, `${deps.length} × valor por dependente`);
  }
  out.deductionLines = lines;
  if (!cfg) return out;
  const model = (deductions: number): ModelResult => {
    const base = Math.max(0, taxable - deductions);
    const tax = progressiveTax(base, cfg.brackets);
    const reduction = reductionFor(taxable, tax, cfg.reduction);
    const due = tax - reduction;
    return { deductions, base, tax, reduction, due, withheld, balance: due - withheld };
  };
  out.complete = model(lines.reduce((s, l) => s + l.allowed, 0));
  out.simple = model(Math.min(Math.round(taxable * cfg.simplified.rate / 100), cfg.simplified.cap));
  out.best = taxable === 0 ? null : out.simple.due < out.complete.due ? 'simple' : 'complete';
  return out;
}

export interface GainMonth {
  month: string; pool: string; label: string; sales: number; result: number; exemptGain: number;
  lossUsed: number; taxable: number; rate: number; tax: number; paid: number;
}
export interface GainsReport { months: GainMonth[]; pending: TaxGain[]; tax: number; paid: number; lossCarried: Record<string, number> }
export const gainResult = (g: TaxGain) => (g.cost == null ? null : g.sale_value - g.fees - g.cost);

export function gainsReport(data: TaxData, year: number, cfg: RuleConfig | null): GainsReport {
  const rows = forYear(data.gains, year);
  const rules = cfg?.gains ?? {};
  const pending = rows.filter((g) => !rules[g.category] || g.cost == null);
  const ok = rows.filter((g) => rules[g.category] && g.cost != null);
  const months = [...new Set(ok.map((g) => g.sale_date.slice(0, 7)))].sort();
  const loss: Record<string, number> = {};
  const out: GainMonth[] = [];
  for (const m of months) {
    const inMonth = ok.filter((g) => g.sale_date.startsWith(m));
    const pools = new Map<string, TaxGain[]>();
    for (const g of inMonth) { const p = rules[g.category].pool ?? g.category; pools.set(p, [...(pools.get(p) ?? []), g]); }
    for (const [pool, gs] of pools) {
      let result = 0, exemptGain = 0, sales = 0;
      const rate = rules[gs[0].category].rate;
      for (const cat of new Set(gs.map((g) => g.category))) {
        const cg = gs.filter((g) => g.category === cat);
        const catSales = cg.reduce((s, g) => s + g.sale_value, 0), catRes = cg.reduce((s, g) => s + gainResult(g)!, 0);
        sales += catSales;
        const lim = rules[cat].exemptMonthlySales;
        if (lim != null && catSales <= lim && catRes > 0) { exemptGain += catRes; continue; }
        result += catRes;
      }
      const compensable = rules[gs[0].category].pool != null;
      let taxable = 0, lossUsed = 0;
      if (result < 0) { if (compensable) loss[pool] = (loss[pool] ?? 0) - result; }
      else { lossUsed = compensable ? Math.min(loss[pool] ?? 0, result) : 0; if (compensable) loss[pool] = (loss[pool] ?? 0) - lossUsed; taxable = result - lossUsed; }
      const tax = Math.round(taxable * rate / 100);
      out.push({ month: m, pool, label: pool === 'comum' ? 'Ações, ETFs e BDRs (operações comuns)' : GAIN_CATS[pool] ?? pool, sales, result: gs.reduce((s, g) => s + gainResult(g)!, 0),
        exemptGain, lossUsed, taxable, rate, tax, paid: gs.reduce((s, g) => s + g.tax_paid, 0) });
    }
  }
  return { months: out, pending, tax: out.reduce((s, x) => s + x.tax, 0), paid: rows.reduce((s, g) => s + g.tax_paid, 0), lossCarried: loss };
}

export function wealth(data: TaxData, year: number) {
  const a = forYear(data.assets, year), l = forYear(data.liabilities, year);
  const s = <T,>(xs: T[], f: (x: T) => number | null) => xs.reduce((t, x) => t + (f(x) ?? 0), 0);
  const prevAssets = s(a, (x) => x.prev_value), currAssets = s(a, (x) => x.curr_value);
  const prevDebts = s(l, (x) => x.prev_balance), currDebts = s(l, (x) => x.curr_balance);
  const acquired = a.filter((x) => !x.prev_value && (x.curr_value ?? 0) > 0 && !x.disposal);
  const sold = a.filter((x) => x.disposal === 'vendido'), written = a.filter((x) => x.disposal === 'baixado');
  return {
    prevAssets, currAssets, prevDebts, currDebts, prevNet: prevAssets - prevDebts, currNet: currAssets - currDebts,
    variation: currAssets - currDebts - (prevAssets - prevDebts),
    acquired: { n: acquired.length, value: s(acquired, (x) => x.curr_value) },
    sold: { n: sold.length, value: s(sold, (x) => x.prev_value) },
    written: { n: written.length, value: s(written, (x) => x.prev_value) },
  };
}

const digits = (s: string) => s.replace(/\D/g, '');
export function validDoc(s: string): boolean {
  const d = digits(s);
  if (d.length === 11) {
    if (/^(\d)\1+$/.test(d)) return false;
    const dv = (n: number) => { let t = 0; for (let i = 0; i < n; i++) t += Number(d[i]) * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
  }
  if (d.length === 14) {
    if (/^(\d)\1+$/.test(d)) return false;
    const dv = (n: number) => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const t = w.reduce((s, x, i) => s + x * Number(d[i]), 0); const r = t % 11; return r < 2 ? 0 : 11 - r; };
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  }
  return false;
}
export function maskDoc(s: string): string {
  const d = digits(s);
  if (d.length === 11) return `***.${d.slice(3, 6)}.***-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.***/${d.slice(8, 12)}-**`;
  return d ? '***' : '';
}

export function duplicates<T extends { id: number }>(rows: T[], key: (r: T) => string): Set<number> {
  const seen = new Map<string, number>(); const dup = new Set<number>();
  for (const r of rows) { const k = key(r); const prev = seen.get(k); if (prev != null) { dup.add(prev); dup.add(r.id); } else seen.set(k, r.id); }
  return dup;
}
export const incomeKey = (i: TaxIncome) => `${i.category}|${i.gross}|${i.date ?? ''}|${digits(i.payer_doc) || i.payer.toLowerCase().trim()}`;
export const deductionKey = (d: TaxDeduction) => `${d.category}|${d.amount}|${d.date ?? ''}|${digits(d.provider_doc) || d.provider.toLowerCase().trim()}|${d.beneficiary.toLowerCase().trim()}`;

export interface Alert { level: 'danger' | 'warn' | 'info'; text: string; tab: string }
export function alerts(data: TaxData, year: number, calc: Calc): Alert[] {
  const out: Alert[] = [];
  const inc = forYear(data.income, year), deds = forYear(data.deductions, year), assets = forYear(data.assets, year);
  const docs = forYear(data.documents, year);
  const hasDoc = (t: TaxDocument['link_type'], id: number) => docs.some((d) => d.link_type === t && d.link_id === id && d.file_name);
  if (!calc.cfg) out.push({ level: 'danger', text: `Não há tabela de regras cadastrada para ${year}. O imposto não é calculado.`, tab: 'configuracoes' });
  else if (!calc.validated) out.push({ level: 'warn', text: NOT_VALIDATED, tab: 'configuracoes' });
  const uncl = inc.filter((i) => incomeGroup(i.category) === 'pendente');
  if (uncl.length) out.push({ level: 'danger', text: `${uncl.length} rendimento(s) sem classificação tributária.`, tab: 'rendimentos' });
  const unrev = [...inc, ...deds].filter((x) => !x.reviewed).length;
  if (unrev) out.push({ level: 'warn', text: `${unrev} lançamento(s) importado(s) aguardando revisão.`, tab: 'rendimentos' });
  const noPayer = inc.filter((i) => ['salario', 'prolabore', 'aposentadoria', 'aluguel'].includes(i.category) && !validDoc(i.payer_doc));
  if (noPayer.length) out.push({ level: 'warn', text: `${noPayer.length} rendimento(s) tributável(is) sem CPF/CNPJ válido da fonte pagadora.`, tab: 'rendimentos' });
  const deductible = deds.filter((d) => d.category !== 'informativa');
  const noDoc = deductible.filter((d) => !hasDoc('deduction', d.id));
  if (noDoc.length) out.push({ level: 'warn', text: `${noDoc.length} despesa(s) dedutível(is) sem comprovante anexado.`, tab: 'deducoes' });
  const needProvider = deds.filter((d) => ['medica', 'odonto', 'plano_saude', 'educacao'].includes(d.category) && !validDoc(d.provider_doc));
  if (needProvider.length) out.push({ level: 'warn', text: `${needProvider.length} despesa(s) médica(s)/educação sem CPF/CNPJ válido do prestador.`, tab: 'deducoes' });
  const noDepDoc = forYear(data.dependents, year).filter((d) => !validDoc(d.cpf));
  if (noDepDoc.length) out.push({ level: 'danger', text: `${noDepDoc.length} dependente(s) sem CPF válido (obrigatório).`, tab: 'deducoes' });
  const inv = ['aplicacao', 'acoes', 'etf', 'fii', 'fundos', 'cripto', 'exterior', 'poupanca'];
  const noPos = assets.filter((a) => inv.includes(a.category) && a.curr_value == null && !a.disposal);
  if (noPos.length) out.push({ level: 'warn', text: `${noPos.length} investimento(s) sem posição em 31/12/${year}.`, tab: 'bens' });
  const odd = assets.filter((a) => (a.prev_value ?? 0) < 0 || (a.curr_value ?? 0) < 0 || (a.acquisition_date && a.acquisition_date > `${year}-12-31`)
    || (a.acquisition_date && a.acquisition_date >= `${year}-01-01` && (a.prev_value ?? 0) > 0) || (a.disposal && (a.curr_value ?? 0) > 0) || !a.code);
  if (odd.length) out.push({ level: 'warn', text: `${odd.length} bem(ns) com valores ou classificação inconsistentes (código, datas, valores negativos ou baixado com saldo).`, tab: 'bens' });
  const di = duplicates(inc, incomeKey).size, dd = duplicates(deds, deductionKey).size;
  if (di || dd) out.push({ level: 'warn', text: `Possíveis duplicidades: ${di} rendimento(s) e ${dd} despesa(s) com mesma categoria, valor, data e fonte.`, tab: di ? 'rendimentos' : 'deducoes' });
  const pendGains = gainsReport(data, year, calc.cfg).pending.length;
  if (pendGains) out.push({ level: 'info', text: `${pendGains} operação(ões) pendente(s) de apuração (sem regra validada para a categoria ou sem custo).`, tab: 'operacoes' });
  if (calc.cfg?.obligation) {
    const o = calc.cfg.obligation, w = wealth(data, year);
    if (calc.taxable > o.taxable) out.push({ level: 'info', text: 'Rendimentos tributáveis acima do limite de obrigatoriedade: a declaração é obrigatória.', tab: 'apuracao' });
    if (calc.exempt + calc.exclusive > o.exemptExclusive) out.push({ level: 'info', text: 'Rendimentos isentos/exclusivos acima do limite: a declaração é obrigatória.', tab: 'apuracao' });
    if (w.currAssets > o.assets) out.push({ level: 'info', text: 'Bens e direitos acima do limite em 31/12: a declaração é obrigatória.', tab: 'bens' });
  }
  return out;
}

export function completeness(data: TaxData, year: number, calc: Calc) {
  const inc = forYear(data.income, year), deds = forYear(data.deductions, year), assets = forYear(data.assets, year);
  const docs = forYear(data.documents, year);
  const checks: [string, boolean][] = [
    ['Regras do ano validadas', calc.validated],
    ['Rendimentos cadastrados', inc.length > 0],
    ['Todos os rendimentos classificados', inc.length > 0 && inc.every((i) => incomeGroup(i.category) !== 'pendente')],
    ['Importados revisados', [...inc, ...deds].every((x) => !!x.reviewed)],
    ['Bens e direitos cadastrados', assets.length > 0],
    ['Bens com situação em 31/12', assets.every((a) => a.curr_value != null || !!a.disposal)],
    ['Deduções com comprovante', deds.filter((d) => d.category !== 'informativa').every((d) => docs.some((x) => x.link_type === 'deduction' && x.link_id === d.id && x.file_name))],
    ['Documentos pendentes recebidos', docs.every((d) => !!d.file_name)],
  ];
  return { pct: Math.round(checks.filter((c) => c[1]).length / checks.length * 100), checks };
}

export function incomeByMonth(rows: TaxIncome[], year: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (let m = 1; m <= 12; m++) out[`${year}-${String(m).padStart(2, '0')}`] = 0;
  for (const r of rows) {
    let months: Record<string, number> | null = null;
    try { months = r.months ? JSON.parse(r.months) : null; } catch { months = null; }
    if (months) for (const [k, v] of Object.entries(months)) { if (k in out) out[k] += v; }
    else if (r.date && r.date.slice(0, 7) in out) out[r.date.slice(0, 7)] += r.gross;
  }
  return out;
}

const brl = (c: number | null | undefined) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
export function exportRows(kind: 'income' | 'deductions' | 'assets' | 'liabilities' | 'gains', data: TaxData, year: number): (string | number)[][] {
  switch (kind) {
    case 'income': return [['Ano', 'Grupo', 'Categoria', 'Descrição', 'Fonte pagadora', 'CPF/CNPJ', 'Valor bruto', 'Imposto retido', 'Valor líquido', 'Data', 'Observações'],
      ...forYear(data.income, year).map((i) => [year, INCOME_GROUPS[incomeGroup(i.category)], INCOME_CATS[i.category]?.label ?? i.category, i.description, i.payer, i.payer_doc, brl(i.gross), brl(i.tax_withheld), brl(i.gross - i.tax_withheld), i.date ?? '', i.notes])];
    case 'deductions': return [['Ano', 'Categoria', 'Descrição', 'Beneficiário', 'Prestador', 'CPF/CNPJ', 'Valor pago', 'Data', 'Forma de pagamento', 'Observações'],
      ...forYear(data.deductions, year).map((d) => [year, DEDUCTION_CATS[d.category]?.label ?? d.category, d.description, d.beneficiary, d.provider, d.provider_doc, brl(d.amount), d.date ?? '', d.payment_method, d.notes])];
    case 'assets': return [['Ano', 'Grupo/código', 'Categoria', 'Descrição', 'Instituição/localização', 'CPF/CNPJ', 'Data de aquisição', 'Valor de aquisição', `Situação em 31/12/${year - 1}`, `Situação em 31/12/${year}`, 'Forma de aquisição', 'Baixa', 'Observações'],
      ...forYear(data.assets, year).map((a) => [year, a.code, ASSET_CATS[a.category]?.label ?? a.category, a.description, a.location, a.doc, a.acquisition_date ?? '', brl(a.acquisition_value), brl(a.prev_value), brl(a.curr_value), a.acquisition_form, a.disposal ?? '', a.notes])];
    case 'liabilities': return [['Ano', 'Tipo', 'Credor', 'CPF/CNPJ', 'Descrição', 'Contratação', 'Valor original', `Saldo em 31/12/${year - 1}`, `Saldo em 31/12/${year}`, 'Pagamentos no ano', 'Observações'],
      ...forYear(data.liabilities, year).map((l) => [year, LIABILITY_CATS[l.category] ?? l.category, l.creditor, l.doc, l.description, l.contract_date ?? '', brl(l.original_value), brl(l.prev_balance), brl(l.curr_balance), brl(l.payments), l.notes])];
    case 'gains': return [['Ano', 'Categoria', 'Descrição', 'Aquisição', 'Venda', 'Custo', 'Valor de venda', 'Custos e taxas', 'Ganho/prejuízo', 'Imposto pago', 'Observações'],
      ...forYear(data.gains, year).map((g) => [year, GAIN_CATS[g.category] ?? g.category, g.description, g.acquisition_date ?? '', g.sale_date, brl(g.cost), brl(g.sale_value), brl(g.fees), gainResult(g) == null ? 'pendente' : brl(gainResult(g)), brl(g.tax_paid), g.notes])];
  }
}
