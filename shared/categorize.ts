export type CatSource = 'regra' | 'histórico' | 'código da loja' | 'palavra-chave' | 'forma de pagamento';
export interface Suggestion { category_id: number; source: CatSource }
export interface CatRule { id: number; pattern: string; kind: 'income' | 'expense'; category_id: number }
export interface CatInfo { id: number; name: string; kind: 'income' | 'expense' }

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const PREFIX = String.raw`compra no d[eé]bito(?: via nupay)?|compra (?:no |com )?cart[aã]o(?: de d[eé]bito)?|compra meio de transporte`
  + String.raw`|pix (?:enviado|recebido|emitido)(?: devolvido)?|transfer[eê]ncia (?:enviada|recebida)(?: (?:pelo|via) pix)?`
  + String.raw`|transf(?:er[eê]ncia)? pix(?: (?:enviada|recebida|rem|des))?|envio (?:de )?pix|recebimento (?:de )?pix|pagamento (?:via |de )?pix`
  + String.raw`|reembolso recebido (?:pelo |via )?pix|pagamento de (?:t[ií]tulo|boleto)(?: efetuado)?|pagamento efetuado|estorno|cr[eé]dito(?: b3| evento b3| liberado)?|d[eé]bito(?: b3)?|dep[oó]sito|pix|ted|doc`;
const STATEMENT = new RegExp(String.raw`^(${PREFIX})(?:\s*[—–|:]|\s+-)\s*(\S.*)$`, 'i');
const STATEMENT_NOSEP = /^(pix transf|pix qrs|pix enviado|pix recebido|envio pix)\s+(\S.*)$/i;

export function splitStatement(description: string): [string | null, string] {
  let s = description.trim(), prefix: string | null = null, m;
  while ((m = s.match(STATEMENT) ?? s.match(STATEMENT_NOSEP))) { prefix ??= m[1]; s = m[2].trim(); }
  return [prefix, s];
}

function merchantWords(description: string): string[] {
  let s = splitStatement(description)[1];
  const dash = s.lastIndexOf(' — ');
  if (dash >= 0) s = s.slice(dash + 3);
  s = s.replace(/^no estabelecimento\s+/i, '');
  s = s.split(/\s{2,}/)[0];
  s = s.replace(/\s+(bra|br)$/i, '');
  return norm(s).split(' ').filter((w) => w && !/^\d+$/.test(w)).slice(0, 3);
}
export function merchantKey(description: string): string {
  return merchantWords(description).join('').replace(/\d+$/, '') || norm(description).replace(/ /g, '');
}
export const rulePattern = (description: string) => merchantWords(description).join(' ');

const EXPENSE_KEYWORDS: [RegExp, string[]][] = [
  [/\brenner\b|\briachuelo\b|\bc ?e ?a modas\b|\bzara\b|\bcentauro\b|\bnetshoes\b|\bshein\b|\bhering\b|\bmarisa\b|\byoucom\b|\bdafiti\b|\bzattini\b|\bcalcados\b|\bsapataria\b|\bnike\b|\badidas\b|\bolympikus\b/, ['Roupas e calçados', 'Compras']],
  [/\bkabum\b|\bfast ?shop\b|\bpichau\b|\bterabyte\b|\bsamsung\b|\bxiaomi\b|\bmotorola\b|\bapple store\b|\biplace\b|\bmagazine eletro\w*/, ['Eletrônicos', 'Compras']],
  [/\bleroy\b|\btok ?stok\b|\bcamicado\b|\betna\b|\bmobly\b|\bmadeira ?madeira\b|\bcasa e video\b|\btelhanorte\b|\bcasa show\b|\butilidades\b/, ['Casa e decoração', 'Compras']],
  [/\bsalao\b|\bbarbearia\b|\bbarber\w*|\bcabeleireir\w*|\bmanicure\b|\bestetica\b|\bsephora\b|\bboticario\b|\bnatura\b|\bavon\b|\bperfumaria\b|\bbeleza\b|\bmake\b/, ['Beleza e cuidados pessoais', 'Compras']],
  [/\bfloricultura\b|\bflores\b|\bpresente\w*/, ['Presentes', 'Compras']],
  [/\bmercado ?livre\b|\bmercadolivre\b|\bamazon\b(?! prime)|\bshopee\b|\baliexpress\b|\bmagalu\b|\bmagazine luiza\b|\bamericanas\b|\bcasas bahia\b|\bdecathlon\b|\bkalunga\b/, ['Compras']],
  [/\bifd\b|\bifood\b|\bifood ?com\b|\brappi\b|\b99 ?food\b|\bze delivery\b|\baiqfome\b|\bjames delivery\b|\bdelivery\b/, ['Delivery', 'Alimentação']],
  [/\bpadaria\b|\bpanificadora\b|\bpanificacao\b|\bcafe(teria)?\b|\bstarbucks\b|\bconfeit\w*|\bdoceria\b|\bkopenhagen\b|\bcacau show\b|\bpao quente\b/, ['Padaria e café', 'Alimentação']],
  [/\brestaurante\b|\blanchonete\b|\bpizzaria\b|\bpizza\b|\bburger\b|\bburguer\w*|\bhamburgu\w*|\bmc ?donalds?\b|\bbk\b|\bsubway\b|\boutback\b|\bchurrasc\w*|\bboteco\b|\bbar\b|\bchoperia\b|\bcervejaria\b|\bsushi\b|\btemaki\b|\bkfc\b|\bbobs\b|\bgiraffas\b|\bspoleto\b|\bhabib\w*|\bcoco bambu\b|\bbistro\b|\bacai\b|\bsorvete\w*|\bpastel\w*|\bsalgad\w*|\bcomida\b|\bzig\b/, ['Restaurantes e bares', 'Alimentação']],
  [/\bhortifruti\b|\bsacolao\b|\bacougue\b|\bfeira\b|\bquitanda\b|\bpeixaria\b|\bcasa de carnes\b|\bhortifrutigranjeiro\w*/, ['Hortifruti e açougue', 'Mercado']],
  [/\bsupermerc\w*|\bmercado\b|\bmercadinho\b|\bprezunic\b|\bpao de acucar\b|\bcarrefour\b|\bassai\b|\batacad\w*|\bguanabara\b|\bmundial\b|\bzona sul\b|\bcencosud\b|\bsendas\b|\bst marche\b|\bhirota\b|\bcasas pedro\b|\bemporio\b|\bsams club\b|\bmakro\b|\bcompanhia brasileira de dist\w*|\bcampeao\b|\bmercado extra\b/, ['Mercado']],
  [/\bposto\b|\bshell\b|\bipiranga\b|\besso\b|\bpetrobras\b|\bbr mania\b|\bcombustiv\w*|\bgasolina\b|\bauto posto\b/, ['Combustível']],
  [/\b99 ?app\b|\b99 tecnologia\b|\b99 ride\b|\bdl 99\b|\b99 ?inapp\w*|\b99 pop\b|\buber\b|\bcabify\b|\bindrive\b|\btaxi\b/, ['Transporte por app', 'Transporte']],
  [/\bmetro\b|\bsupervia\b|\bonibus\b|\briocard\b|\bbilhete unico\b|\bbrt\b|\bvlt\b|\bbarcas\b|\bmeio de transporte\b|\bjae\b|\bsptrans\b/, ['Transporte público', 'Transporte']],
  [/\bestacionamento\b|\bestapar\b|\b\w*park\b|\bsem parar\b|\bconectcar\b|\bveloe\b|\bpedagio\b|\bauto ?pista\b|\becoponte\b|\bccr\b|\brodovia\b|\bzona azul\b/, ['Estacionamento e pedágio', 'Transporte']],
  [/\blocaliza\w*|\bmovida\b|\bunidas\b|\bhertz\b|\brent a car\b/, ['Aluguel de carro', 'Transporte']],
  [/\boficina\b|\bmecanica\b|\bpneu\w*|\bauto ?pecas\b|\blava ?jato\b|\bborracharia\b|\bauto center\b|\bvistoria\b/, ['Manutenção do veículo', 'Transporte']],
  [/\bfarmacia\b|\bdrogaria\b|\bdrogas ?mil\b|\bdroga ?raia\b|\braia ?\d+\b|\bdrogasil\b|\bpacheco\b|\bpague menos\b|\bpanvel\b|\bvenancio\b|\bfarma\b/, ['Farmácia', 'Saúde']],
  [/\bacademia\b|\bsmart ?fit\b|\bbluefit\b|\bselfit\b|\bwellhub\b|\bgympass\b|\btotal ?pass\b|\bcrossfit\b|\bpilates\b|\bnatacao\b/, ['Academia e esportes', 'Saúde']],
  [/\bhospital\b|\bclinica\b|\blaborat\w*|\bdentist\w*|\bodonto\w*|\bpsicolog\w*|\bfisio\w*|\bmedic\w*|\bexame\w*|\bconsulta\b|\bdasa\b|\bfleury\b|\blabs\b/, ['Consultas e exames', 'Saúde']],
  [/\bunimed\b|\bamil\b|\bhapvida\b|\bsulamerica saude\b|\bbradesco saude\b|\bplano de saude\b|\bnotredame\b/, ['Saúde']],
  [/\bnetflix\b|\bspotify\b|\bdisney\b|\bhbo\b|\bprime video\b|\bamazon prime\b|\byoutube\b|\bdeezer\b|\bglobo ?play\b|\bparamount\b|\bcrunchyroll\b|\bapple tv\b|\bstar plus\b|\btidal\b/, ['Streaming', 'Assinaturas']],
  [/\bgoogle one\b|\bicloud\b|\bapple ?com ?bill\b|\bapplecombill\b|\bdiscord\b|\bchatgpt\b|\bopenai\b|\bclaude\b|\banthropic\b|\bcanva\b|\bmicrosoft\b|\badobe\b|\bdropbox\b|\bnotion\b|\bpierre\b|\btinder\b|\bbumble\b|\bgoogle play\b|\bassinatura\b|\bbytedance\b|\btiktok\b/, ['Apps e software', 'Assinaturas']],
  [/\bsteam\b|\bplaystation\b|\bpsn\b|\bxbox\b|\bnintendo\b|\bea sports\b|\bepic games\b|\briot\b|\broblox\b|\bgarena\b|\bvalve\b/, ['Jogos', 'Lazer']],
  [/\bcinema\w*|\bcinemark\b|\bingresso\w*|\bsympla\b|\beventim\b|\bteatro\b|\bfestival\b|\bticket ?master\b|\bshow\b/, ['Cinema e eventos', 'Lazer']],
  [/\bbooking\b|\bairbnb\b|\bhotel\w*|\bpousada\b|\bhostel\b|\bhurb\b|\bresort\b/, ['Hospedagem', 'Viagens']],
  [/\blatam\b|\bvoegol\b|\bgol linhas\b|\bvoeazul\b|\bazul linhas\b|\bdecolar\b|\bsmiles\b|\b123 ?milhas\b|\bmax ?milhas\b|\brodoviaria\b|\bbuser\b|\bclickbus\b|\bpassage\w*/, ['Passagens', 'Viagens']],
  [/\bsimples nacional\b|\bdas mei\b|\bpgmei\b/, ['DAS / MEI', 'Impostos']],
  [/\bdarf\b|\biptu\b|\bipva\b|\bdetran\b|\breceita federal\b|\bimposto\b|\btributo\b|\blicenciamento\b/, ['Impostos']],
  [/\baluguel\b|\bcondominio\b|\bquinto ?andar\b|\bimobiliaria\b/, ['Moradia']],
  [/\blight\b|\benel\b|\bcemig\b|\bcopel\b|\bneoenergia\b|\bcelpe\b|\bcoelba\b|\benergia\b|\bconta de luz\b/, ['Energia elétrica', 'Contas']],
  [/\bcedae\b|\bsabesp\b|\bcopasa\b|\bnaturgy\b|\bcomgas\b|\bultragaz\b|\bliquigas\b|\bsupergasbras\b|\bconta de (agua|gas)\b|\baguas do rio\b/, ['Água e gás', 'Contas']],
  [/\bclaro\b|\bvivo\b|\btim\b|\boi\b|\bsky\b|\bnet virtua\b|\binternet\b|\btelefonia\b|\brecarga\b|\bfibra\b/, ['Celular e internet', 'Contas']],
  [/\bseguro\w*|\bprudential\b|\bprudent\b|\bporto seguro\b|\bmapfre\b|\btokio marine\b|\bazul seguros\b|\bsuhai\b/, ['Seguros', 'Contas']],
  [/\btarifa\w*|\banuidade\b|\bmanutencao de conta\b|\bpacote de servicos\b|\bcesta de servicos\b/, ['Tarifas bancárias', 'Contas']],
  [/\bencargos?\b|\bjuros\b|\biof\b|\bmulta\b|\bmora\b|\brotativo\b/, ['Juros, IOF e encargos', 'Contas']],
  [/\blivraria\b|\bcurso\w*|\budemy\b|\balura\b|\bcoursera\b|\bhotmart\b|\bkindle\b|\bestante virtual\b/, ['Livros e cursos', 'Educação']],
  [/\bescola\b|\bfaculdade\b|\buniversidade\b|\bpapelaria\b|\bmensalidade escolar\b/, ['Educação']],
  [/\bpetz\b|\bcobasi\b|\bpet ?shop\b|\bveterinar\w*|\bracao\b/, ['Pets']],
  [/\bdoacao\b|\bvakinha\b|\bdizimo\b|\bigreja\b|\bong\b/, ['Doações']],
];
const INCOME_KEYWORDS: [RegExp, string[]][] = [
  [/\bsalario\b|\bfolha\b|\bproventos\b|\bpro labore\b/, ['Salário']],
  [/\bifood ?com agencia\b|\bmaster delivery\b|\bloggi\b|\blalamove\b|\bentregador\b|\b99 entrega\w*/, ['Entregas por aplicativo', 'Freelance']],
  [/\bcashback\b|\bmeliuz\b|\bmy ?cashback\b/, ['Cashback', 'Reembolso']],
  [/\breembolso\b|\bestorno\b|\bdevolucao\b|\bpix enviado devolvido\b/, ['Reembolso']],
  [/\brendimento\w*|\bjuros\b|\bdividendo\w*|\bjcp\b/, ['Investimentos']],
];

const EXPENSE_FALLBACK: [RegExp, string[]][] = [
  [/\bglobal account\b|\bconta global\b/, ['Transferência entre minhas contas']],
  [/^pix enviado\b|^pix recebido devolvido\b|^pix\b|^transf\w* (enviada )?(pelo |via )?pix\b|^envio (de )?pix\b|^pagamento (via |de )?pix\b/, ['Pix enviado']],
  [/^transferencia\b|\bted\b|\bdoc\b/, ['TED/DOC enviado']],
  [/\bsaque\b/, ['Saque']],
  [/^pagamento de titulo\b|\bboleto\b/, ['Boletos']],
];
const INCOME_FALLBACK: [RegExp, string[]][] = [
  [/\bglobal account\b|\bconta global\b/, ['Transferência entre minhas contas']],
  [/^pix recebido\b|^pix\b|^transf\w* (recebida )?(pelo |via )?pix\b|^recebimento (de )?pix\b/, ['Pix recebido']],
  [/^transferencia recebida\b|^transferencia\b|\bted\b|\bdoc\b/, ['TED/DOC recebido']],
  [/^deposito\b/, ['Depósito']],
];

const MCC: [number, number, string[]][] = [
  [5411, 5412, ['Mercado']], [5422, 5422, ['Hortifruti e açougue', 'Mercado']], [5441, 5451, ['Mercado']], [5499, 5499, ['Mercado']],
  [5812, 5813, ['Restaurantes e bares', 'Alimentação']], [5814, 5814, ['Restaurantes e bares', 'Alimentação']], [5811, 5811, ['Delivery', 'Alimentação']], [5462, 5462, ['Padaria e café', 'Alimentação']],
  [5541, 5542, ['Combustível']], [5172, 5172, ['Combustível']],
  [4121, 4121, ['Transporte por app', 'Transporte']], [4111, 4112, ['Transporte público', 'Transporte']], [4131, 4131, ['Transporte público', 'Transporte']],
  [4784, 4784, ['Estacionamento e pedágio', 'Transporte']], [7523, 7523, ['Estacionamento e pedágio', 'Transporte']], [7512, 7512, ['Aluguel de carro', 'Transporte']],
  [7531, 7549, ['Manutenção do veículo', 'Transporte']], [5531, 5533, ['Manutenção do veículo', 'Transporte']],
  [5912, 5912, ['Farmácia', 'Saúde']], [8011, 8099, ['Consultas e exames', 'Saúde']], [7997, 7997, ['Academia e esportes', 'Saúde']], [7230, 7230, ['Beleza e cuidados pessoais', 'Compras']], [7298, 7298, ['Beleza e cuidados pessoais', 'Compras']],
  [4899, 4899, ['Streaming', 'Assinaturas']], [5815, 5815, ['Streaming', 'Assinaturas']], [5816, 5816, ['Jogos', 'Lazer']], [5817, 5818, ['Apps e software', 'Assinaturas']],
  [7832, 7832, ['Cinema e eventos', 'Lazer']], [7922, 7922, ['Cinema e eventos', 'Lazer']], [7991, 7996, ['Lazer']], [7999, 7999, ['Lazer']],
  [3501, 3999, ['Hospedagem', 'Viagens']], [7011, 7011, ['Hospedagem', 'Viagens']], [3000, 3350, ['Passagens', 'Viagens']], [4511, 4511, ['Passagens', 'Viagens']], [4722, 4722, ['Viagens']],
  [5611, 5699, ['Roupas e calçados', 'Compras']], [5732, 5734, ['Eletrônicos', 'Compras']], [5712, 5719, ['Casa e decoração', 'Compras']], [5992, 5992, ['Presentes', 'Compras']],
  [5311, 5311, ['Compras']], [5942, 5943, ['Livros e cursos', 'Educação']], [5964, 5969, ['Compras']], [5999, 5999, ['Compras']],
  [8211, 8299, ['Educação']], [742, 742, ['Pets']], [5995, 5995, ['Pets']], [4900, 4900, ['Contas']], [4814, 4814, ['Celular e internet', 'Contas']],
  [6300, 6300, ['Seguros', 'Contas']], [9311, 9311, ['Impostos']], [8398, 8398, ['Doações']], [8661, 8661, ['Doações']],
];

export interface Categorizer { suggest(description: string, kind: 'income' | 'expense', mcc?: number | null): Suggestion | null }

export function buildCategorizer(categories: CatInfo[], rules: CatRule[], history: [string, 'income' | 'expense', number][]): Categorizer {
  const byName = new Map(categories.map((c) => [`${c.kind}|${norm(c.name)}`, c.id]));
  const idOf = (name: string, kind: string) => byName.get(`${kind}|${norm(name)}`) ?? null;
  const valid = new Set(categories.map((c) => `${c.kind}|${c.id}`));
  const others = new Set(categories.filter((c) => norm(c.name) === 'outros').map((c) => c.id));
  const counts = new Map<string, Map<number, number>>();
  for (const [desc, kind, cat] of history) {
    if (others.has(cat)) continue;
    const k = `${kind}|${merchantKey(desc)}`;
    const m = counts.get(k) ?? new Map<number, number>();
    m.set(cat, (m.get(cat) ?? 0) + 1); counts.set(k, m);
  }
  const learned = new Map([...counts].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  const ruleList = rules.map((r) => ({ ...r, p: norm(r.pattern) })).filter((r) => r.p).sort((a, b) => b.p.length - a.p.length);
  return {
    suggest(description, kind, mcc) {
      const text = norm(description);
      const ok = (id: number | null, source: CatSource): Suggestion | null => (id != null && valid.has(`${kind}|${id}`) && !others.has(id) ? { category_id: id, source } : null);
      for (const r of ruleList) if (r.kind === kind && ` ${text} `.includes(` ${r.p} `)) { const s = ok(r.category_id, 'regra'); if (s) return s; }
      const h = learned.get(`${kind}|${merchantKey(description)}`);
      if (h != null) { const s = ok(h, 'histórico'); if (s) return s; }
      const first = (names: string[], source: CatSource) => { for (const n of names) { const s = ok(idOf(n, kind), source); if (s) return s; } return null; };
      if (mcc && kind === 'expense') {
        const m = MCC.find(([a, b]) => mcc >= a && mcc <= b);
        if (m) { const s = first(m[2], 'código da loja'); if (s) return s; }
      }
      for (const [re, names] of kind === 'expense' ? EXPENSE_KEYWORDS : INCOME_KEYWORDS) if (re.test(text)) { const s = first(names, 'palavra-chave'); if (s) return s; }
      for (const [re, names] of kind === 'expense' ? EXPENSE_FALLBACK : INCOME_FALLBACK) if (re.test(text)) { const s = first(names, 'forma de pagamento'); if (s) return s; }
      return null;
    },
  };
}
