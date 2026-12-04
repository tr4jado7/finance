import { norm, splitStatement } from './categorize.ts';

const PROCESSORS: Record<string, string> = {
  ifd: 'iFood', '99food': '99Food', mp: 'Mercado Pago', mercadopago: 'Mercado Pago', pg: 'PagSeguro', pag: 'PagBank', htm: 'Hotmart', jimcom: 'Jim',
  infpay: 'InfinitePay', kiwify: 'Kiwify', zig: 'Zig', sumup: 'SumUp', dl: '', ec: '', ebn: '',
};

const BRANDS: [RegExp, string][] = [
  [/\bifood ?com\b|\bifood\b/, 'iFood'], [/\banthropic\b|\bclaude\b/, 'Claude'], [/\bchatgpt\b|\bopenai\b/, 'ChatGPT'], [/\btiktok\b/, 'TikTok Shop'],
  [/\b99 ?food\b/, '99Food'], [/\b99 ?inapp\w*/, '99 (pagamento no app)'], [/\b99 ?app\b|\b99 ride\b|\bdl 99\b|\b99 pop\b/, '99 Corrida'],
  [/\buber\b/, 'Uber'], [/\bpao de acucar\b/, 'Pão de Açúcar'], [/\bprezunic\b/, 'Prezunic'], [/\bassai\b/, 'Assaí Atacadista'],
  [/\bcarrefour\b/, 'Carrefour'], [/\bguanabara\b/, 'Guanabara'], [/\bhortifruti\b|\bhnt\b/, 'Hortifruti'],
  [/\bapple ?com ?bill\b|\bapplecombill\b/, 'Apple'], [/\bprudent\w*/, 'Prudential'], [/\bnetflix\b/, 'Netflix'], [/\bspotify\b/, 'Spotify'],
  [/\btinder\b/, 'Tinder'], [/\bgoogle pierre\b|\bpierre\b/, 'Pierre'], [/\bea sports\b/, 'EA Sports FC'], [/\bstumble guys\b/, 'Stumble Guys'],
  [/\bbooking\b/, 'Booking.com'], [/\blocaliza\w*/, 'Localiza'], [/\bmercado ?livre\b|\bmercadolivre\b/, 'Mercado Livre'], [/\bmelimais\b/, 'Meli+'],
  [/\baliexpress\b/, 'AliExpress'], [/\bshopee\b|\bshpp\b/, 'Shopee'], [/\bmagalu\b|\bmagazine lu\w*/, 'Magalu'], [/\bamericanas\b/, 'Americanas'],
  [/\briachuelo\b/, 'Riachuelo'], [/\bcentauro\b/, 'Centauro'], [/\bdrogaria pacheco\b|\bpacheco\b/, 'Drogaria Pacheco'],
  [/\bdroga ?raia\b|\braia ?\d+\b/, 'Droga Raia'], [/\bdrogasil\b/, 'Drogasil'], [/\bmetro rj\b|\bmetrorio\b/, 'MetrôRio'], [/\bjae\b/, 'Jaé'],
  [/\bsmart ?fit\b/, 'Smart Fit'], [/\bsimples nacional\b/, 'Simples Nacional (DAS)'], [/\breceita federal\b/, 'Receita Federal'],
  [/\bkfc\b/, 'KFC'], [/\bdominos\b/, "Domino's"], [/\bmc ?donalds?\b/, "McDonald's"], [/\bburger king\b|\bbk\b/, 'Burger King'],
];

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no']);
const ACRONYMS = new Set(['iof', 'das', 'mei', 'jh', 'mm', 'mx', 'ii', 'iii', 'bb', 'cbd', 'hnt', 'rj', 'sp', 'b3', 'pix', 'ted', 'doc', 'ipva', 'iptu', 'inss', 'fgts', 'cnpj', 'cpf', 'nfs', 'dsl', 'hlc', 'nycc', 'bg', 'fm', 'cp']);
const CORP_TAIL = new Set(['ltda', 'sa', 's/a', 'eireli', 'epp', 'me', 'cia']);
const CITY_TAIL = /\s*(rio de janei\w*|r\.? de janei\w*|sao paulo|niteroi|duque de caxi\w*|nova iguacu|belo horizo\w*|osasco|curitiba|diadema|jundia\w*|mage|jacarau)\s*(bra?)?$/i;
const DOC = /\b\d{2,3}\.\d{3}\.\d{3}(\/\d{4}-\d{2})?\b|\b\d{8,14}\b/g;

function titleCase(s: string) {
  const words = s.toLowerCase().split(/\s+/).filter(Boolean);
  while (words.length > 1 && (STOP.has(words[words.length - 1]) || /^[a-z]$/.test(words[words.length - 1]) || CORP_TAIL.has(words[words.length - 1]))) words.pop();
  return words.map((w, i) => (ACRONYMS.has(w) ? w.toUpperCase() : i > 0 && STOP.has(w) ? w : /\d/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ');
}

function segmentOf(raw: string) {
  const [prefix, s] = splitStatement(raw);
  const m = prefix ? null : s.match(/^(.*?)(?:\s+[—-]\s+|\s*\|\s*)(.*)$/);
  let seg = s;
  if (m) {
    const [, head, rest] = m;
    if (/^[\d\s./-]*$/.test(rest)) seg = head;
    else seg = `${head} · ${rest}`;
  }
  return seg.replace(/^no estabelecimento\s+/i, '').trim();
}

export function cleanText(raw: string): string {
  let s = segmentOf(raw);
  s = s.split(/\s{2,}/)[0];
  s = s.replace(/\s+\d{2}\/\d{2}(\/\d{2,4})?$/, '').replace(/\s+(bra|br)$/i, '').replace(CITY_TAIL, '');
  s = s.replace(DOC, ' ').replace(/[*_]+/g, ' ').replace(/^(\d+\s+)+/, '')
    .replace(/^\d{5,}(?=[a-z])/i, '').replace(/[.,;:]+$/, '');
  const words = s.trim().split(/\s+/);
  while (words.length > 1 && /^-?(lj)?\d+[a-z]?$|^[a-z]\d{2,}$/i.test(words[words.length - 1].replace(/^-/, ''))) words.pop();
  return titleCase(words.join(' ').replace(/-\d+$/, '').replace(/\s+-\s+.*$/, '').trim()) || raw.trim();
}

function processor(segment: string): [string, string] | null {
  const m = segment.match(/^([A-Za-z0-9.]+)\s*\*\s*(.+)$/);
  if (!m) return null;
  const code = m[1].toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!(code in PROCESSORS)) return null;
  const inner = processor(m[2].trim());
  if (inner) return [PROCESSORS[code] || inner[0], inner[1]];
  return [PROCESSORS[code], m[2].trim()];
}

export function displayName(description: string): string {
  const seg = segmentOf(description);
  const p = processor(seg);
  if (p) {
    const brand = BRANDS.find(([re]) => re.test(norm(p[1])))?.[1];
    const name = brand ?? cleanText(p[1]);
    if (!p[0]) return name;
    return p[0] === 'iFood' || p[0] === '99Food' ? `${p[0]} · ${name}` : `${name} (${p[0]})`;
  }
  if (/\b99 tecnologia\b/.test(norm(seg))) return /receb/i.test(splitStatement(description)[0] ?? '') ? '99' : '99 Corrida';
  const brand = BRANDS.find(([re]) => re.test(norm(seg)))?.[1];
  return brand ?? cleanText(description);
}

export const nameKey = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s*[—–-]\s*/g, ' - ').replace(/\s+/g, ' ').trim();

export function autoName(description: string): string {
  const name = displayName(description);
  const head = splitStatement(description)[0];
  if (!head) return name;
  const prefix = head === head.toUpperCase() ? head[0] + head.slice(1).toLowerCase() : head;
  return `${prefix} - ${name}`;
}
