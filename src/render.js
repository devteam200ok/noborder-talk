// Turns a phrase + values into a sentence in any language. Shared by the app,
// the build (downloads) and the tests. No dependencies: numbers, money, dates,
// units, countries and currencies are formatted by the Intl API of the browser.

export const VERSION = 1;
export const MAX_ITEMS = 30;
export const UNITS_DURATION = ['day', 'week', 'month'];
export const UNITS_WEIGHT = ['kilogram', 'gram', 'pound'];
export const UNITS_SIZE = ['centimeter', 'meter', 'inch'];
// The app's languages, in the order of the language menus.
export const LANGUAGES = ['en', 'es', 'pt', 'fr', 'de', 'it', 'nl', 'pl', 'ro', 'cs', 'hu', 'el', 'sv', 'da', 'fi', 'nb', 'ru', 'uk', 'bg', 'tr', 'ar', 'he', 'fa', 'ur', 'hi', 'bn', 'ta', 'te', 'mr', 'ne', 'si', 'id', 'ms', 'fil', 'th', 'vi', 'km', 'lo', 'my', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'mn', 'kk', 'uz', 'ka', 'sw', 'am', 'ha', 'yo', 'zu'];
// Countries and currencies offered in the app (names come from Unicode CLDR).
export const COUNTRIES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
export const CURRENCIES = 'USD EUR GBP JPY CNY KRW KHR THB VND LAK MMK IDR MYR PHP SGD HKD TWD INR BDT NPR LKR PKR AUD NZD CAD MXN BRL ARS CLP COP PEN CHF SEK NOK DKK PLN CZK HUF RON TRY RUB UAH KZT MNT UZS GEL AED SAR QAR EGP MAD ILS IRR NGN KES TZS UGX ETB GHS ZAR XOF'.split(' ');

const cache = new Map();
function memo(key, make) {
  if (!cache.has(key)) {
    try { cache.set(key, make()); } catch { cache.set(key, null); }
  }
  return cache.get(key);
}
// English uses international English for numbers and money: "US$12.00", not "$12.00".
const numLocale = (lang) => (lang === 'en' ? 'en-001' : lang);
const nf = (lang, o = {}) => memo(`nf|${lang}|${JSON.stringify(o)}`, () => new Intl.NumberFormat(numLocale(lang), o)) || memo(`nf|en|${JSON.stringify(o)}`, () => new Intl.NumberFormat('en-001', o));
const pr = (lang) => memo(`pr|${lang}`, () => new Intl.PluralRules(lang)) || memo('pr|en', () => new Intl.PluralRules('en'));
const dn = (lang, type) => memo(`dn|${lang}|${type}`, () => new Intl.DisplayNames([lang], { type }));

// Language packs built by scripts/build.mjs carry "_intl": locale data from
// Unicode CLDR (scripts/intl.mjs). Names, dates, durations and units always
// come from it, so every browser writes them the same way. Numbers and money
// use the browser's Intl when it knows the language, else "_intl" too.
const I = (pack) => (pack && pack._intl) || null;
const browserKnows = (lang) => memo(`sup|${lang}`, () => Intl.NumberFormat.supportedLocalesOf([lang]).length > 0);
export const _force = { shipped: false }; // tests: always use "_intl"
const useShipped = (lang, pack) => !!I(pack) && (_force.shipped || !browserKnows(lang));

function shippedNumber(x, n, minFrac, maxFrac) {
  const fixed = Math.abs(Number(n)).toFixed(maxFrac);
  let [int, frac = ''] = fixed.split('.');
  frac = frac.replace(/0+$/, '');
  if (frac.length < minFrac) frac = frac.padEnd(minFrac, '0');
  int = int.replace(/\B(?=(\d{3})+(?!\d))/g, '\u0001');
  const s = `${Number(n) < 0 ? '-' : ''}${int.split('\u0001').join(x.num.g)}${frac ? x.num.d + frac : ''}`;
  return s.replace(/[0-9]/g, (dg) => x.digits[dg]);
}
const currencyDigits = (c) => memo(`cd|${c}`, () => new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits) ?? 2;

export function formatNumber(lang, n, pack) {
  if (useShipped(lang, pack)) return shippedNumber(I(pack), n, 0, 3);
  return nf(lang, { maximumFractionDigits: 3 }).format(Number(n));
}
export function formatMoney(lang, amount, currency, pack) {
  if (useShipped(lang, pack)) {
    const x = I(pack);
    const d = currencyDigits(currency);
    return x.money.p.replace('{n}', shippedNumber(x, amount, d, d)).replace('{c}', x.money.s[currency] || currency);
  }
  return nf(lang, { style: 'currency', currency }).format(Number(amount));
}
const digitsOf = (pack, s) => (I(pack) ? String(s).replace(/[0-9]/g, (dg) => I(pack).digits[dg]) : String(s));
export function formatDate(lang, pack, iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const x = I(pack);
  if (x) return x.date.p.replace('{d}', digitsOf(pack, d)).replace('{M}', x.date.m[m - 1]).replace('{y}', digitsOf(pack, y));
  const f = memo(`df|${lang}`, () => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'UTC' })) || new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });
  return f.format(Date.UTC(y, m - 1, d));
}
export function regionName(lang, pack, code) {
  const x = I(pack);
  return (x && x.region[code]) || (dn(lang, 'region') && dn(lang, 'region').of(code)) || code;
}
export function currencyName(lang, pack, code) {
  const x = I(pack);
  return (x && x.currency[code]) || (dn(lang, 'currency') && dn(lang, 'currency').of(code)) || code;
}
export function languageName(lang, pack, code) {
  const x = I(pack);
  return (x && x.lang && x.lang[code]) || (dn(lang, 'language') && dn(lang, 'language').of(code)) || code;
}
export function unitSymbol(lang, unit, pack) {
  const x = I(pack);
  if (x && x.sym && x.sym[unit]) return x.sym[unit];
  if (x && x.unit && x.unit[unit]) return x.unit[unit].replace('{n}', '').trim();
  const parts = nf(lang, { style: 'unit', unit, unitDisplay: 'short' }).formatToParts(1);
  const u = parts.filter((p) => p.type === 'unit').map((p) => p.value).join('').trim();
  return u || unit;
}

function enumText(pack, en, key) {
  return (pack && pack.enum && pack.enum[key]) ?? (en.enum && en.enum[key]);
}

// One value, formatted for the reader. Types are listed in data/phrases.json.
export function formatValue(lang, pack, en, type, v) {
  const x = I(pack);
  try {
    switch (type) {
      case 'qty': {
        const [n, unit] = v;
        const forms = enumText(pack, en, `unit.${unit}`) || {};
        const form = forms[pr(lang).select(Number(n))] || forms.other || `{n} ${unit}`;
        return form.replace('{n}', formatNumber(lang, n, pack));
      }
      case 'unit': {
        const forms = enumText(pack, en, `unit.${v}`) || {};
        return forms.name || String(v);
      }
      case 'money': return formatMoney(lang, v[0], v[1], pack);
      case 'percent': {
        if (useShipped(lang, pack)) return `${shippedNumber(x, v, 0, 2)}%`;
        return nf(lang, { style: 'percent', maximumFractionDigits: 2 }).format(Number(v) / 100);
      }
      case 'date': return formatDate(lang, pack, v);
      case 'duration': {
        const [n, u] = v;
        if (x && x.dur && x.dur[u]) {
          const forms = x.dur[u];
          const form = forms[pr(lang).select(Number(n))] || forms.other || Object.values(forms)[0];
          return form.replace('{n}', formatNumber(lang, n, pack));
        }
        return nf(lang, { style: 'unit', unit: u, unitDisplay: 'long', maximumFractionDigits: 1 }).format(Number(n));
      }
      case 'weight': {
        const [n, u] = v;
        if (x && x.unit && x.unit[u]) return x.unit[u].replace('{n}', formatNumber(lang, n, pack));
        return nf(lang, { style: 'unit', unit: u, unitDisplay: 'short', maximumFractionDigits: 3 }).format(Number(n));
      }
      case 'size': {
        const [l, w, h, u] = v;
        const nums = [l, w, h].filter((y) => typeof y === 'number').map((y) => formatNumber(lang, y, pack));
        return `${nums.join(' × ')} ${unitSymbol(lang, u, pack)}`;
      }
      case 'country': return regionName(lang, pack, v);
      case 'currency': return currencyName(lang, pack, v);
      case 'text': return String(v);
      default: {
        const t = enumText(pack, en, `${type}.${v}`);
        return typeof t === 'string' ? t : String(v);
      }
    }
  } catch {
    return Array.isArray(v) ? v.join(' ') : String(v);
  }
}

// The sentence as parts: [{ s: 'text' }, { s: '20 pieces', name: 'qty', type: 'qty' }, …].
// Missing values become "…". Missing translations fall back to English.
export function renderParts(lang, pack, en, phrase, values = {}) {
  const tpl = (pack && pack.phrases && pack.phrases[phrase.id]) || en.phrases[phrase.id] || phrase.id;
  const out = [];
  let last = 0;
  for (const m of tpl.matchAll(/\{(\w+)\}/g)) {
    if (m.index > last) out.push({ s: tpl.slice(last, m.index) });
    const type = phrase.vars[m[1]];
    const v = values[m[1]];
    if (!type) out.push({ s: m[0] });
    else if (v === undefined || v === null || v === '') out.push({ s: '…', name: m[1], type, empty: true });
    else out.push({ s: formatValue(lang, pack, en, type, v), name: m[1], type });
    last = m.index + m[0].length;
  }
  if (last < tpl.length) out.push({ s: tpl.slice(last) });
  // "20 декабря 2026 г." + "." or "2027. január 20." + "." would end in "..": keep one period.
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i].type && !out[i].empty && out[i].s.endsWith('.') && out[i + 1].s.startsWith('.') && !out[i + 1].type) out[i + 1] = { s: out[i + 1].s.slice(1) };
  }
  return out;
}

export function render(lang, pack, en, phrase, values = {}) {
  return renderParts(lang, pack, en, phrase, values).map((p) => p.s).join('');
}

// Values arrive in links from other people: keep only well-formed ones.
const num = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
export function validValue(type, x, enums) {
  switch (type) {
    case 'qty': return Array.isArray(x) && x.length === 2 && num(x[0], 0, 1e9) && enums.unit.includes(x[1]);
    case 'unit': return enums.unit.includes(x);
    case 'money': return Array.isArray(x) && x.length === 2 && num(x[0], 0, 1e13) && /^[A-Z]{3}$/.test(x[1]);
    case 'percent': return num(x, 0, 1000);
    case 'date': return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(`${x}T00:00:00Z`));
    case 'duration': return Array.isArray(x) && x.length === 2 && num(x[0], 0, 10000) && UNITS_DURATION.includes(x[1]);
    case 'weight': return Array.isArray(x) && x.length === 2 && num(x[0], 0, 1e7) && UNITS_WEIGHT.includes(x[1]);
    case 'size': return Array.isArray(x) && x.length === 4 && num(x[0], 0, 1e6) && num(x[1], 0, 1e6) && (x[2] === null || num(x[2], 0, 1e6)) && UNITS_SIZE.includes(x[3]);
    case 'country': return typeof x === 'string' && /^[A-Z]{2}$/.test(x);
    case 'currency': return typeof x === 'string' && /^[A-Z]{3}$/.test(x);
    case 'text': return typeof x === 'string' && x.trim().length > 0 && x.length <= 200;
    default: return Array.isArray(enums[type]) && enums[type].includes(x);
  }
}
export function cleanValues(phrase, values, enums) {
  const out = {};
  if (!values || typeof values !== 'object') return out;
  for (const [name, type] of Object.entries(phrase.vars)) {
    if (validValue(type, values[name], enums)) out[name] = values[name];
  }
  return out;
}
export const isComplete = (phrase, values, enums) => Object.entries(phrase.vars).every(([name, type]) => validValue(type, values[name], enums));

// Numbers typed with any digits (០១២, ٠١٢, ๐๑๒ …) and the reader's separators.
const ZEROS = [0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620, 0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10];
function asciiDigits(s) {
  let t = '';
  for (const ch of String(s)) {
    const cp = ch.codePointAt(0);
    const z = ZEROS.find((z0) => cp >= z0 && cp <= z0 + 9);
    if (z !== undefined) t += String(cp - z);
    else if (ch === '\u066b') t += '.';
    else if (ch === '\u066c' || ch === '\u060c') t += ',';
    else t += ch;
  }
  return t;
}
export function parseNum(input, lang = 'en', int = false) {
  let t = asciiDigits(input).replace(/[\s\u00a0\u202f'\u2019_]/g, '');
  if (!t || /[^0-9.,]/.test(t)) return NaN;
  const typed = t;
  let dec = '.';
  try {
    const parts = new Intl.NumberFormat(lang).formatToParts(1000.5);
    dec = asciiDigits((parts.find((p) => p.type === 'decimal') || {}).value || '.');
  } catch { /* keep "." */ }
  const dots = t.split('.').length - 1;
  const commas = t.split(',').length - 1;
  if (dots && commas) {
    const d = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
    t = t.split(d === '.' ? ',' : '.').join('').replace(d, '.');
  } else if (dots + commas === 1) {
    const c = dots ? '.' : ',';
    const after = t.split(c)[1];
    // "1.500" means 1500 where "." groups thousands; "12.5" and "12,5" are decimals.
    t = (c !== dec && after.length === 3) ? t.replace(c, '') : t.replace(c, '.');
  } else if (dots + commas > 1) {
    t = t.replace(/[.,]/g, '');
  }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return NaN;
  const n = Number(t);
  if (!Number.isFinite(n)) return NaN;
  if (int && !Number.isInteger(n)) {
    // Whole numbers only: "1.500" or "1,500" can only mean one thousand five hundred.
    const g = /^(\d{1,3})[.,](\d{3})$/.exec(typed);
    return g ? Number(g[1] + g[2]) : NaN;
  }
  return n;
}

// Links carry the whole message: #m=<base64url(JSON)>. Nothing is stored on a server.
function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

// message: { from: 'km', to: 'ko', items: [{ n: 48, v: { qty: [20, 'piece'] } }] }
export function encodeMessage(msg) {
  return b64urlEncode(JSON.stringify({ v: VERSION, f: msg.from, t: msg.to, m: msg.items.map((it) => (it.v && Object.keys(it.v).length ? [it.n, it.v] : [it.n])) }));
}
export function decodeMessage(s) {
  if (typeof s !== 'string' || s.length > 8000) throw new Error('bad message');
  const o = JSON.parse(b64urlDecode(s));
  if (!o || o.v !== VERSION || !Array.isArray(o.m)) throw new Error('bad message');
  const code = (c) => (typeof c === 'string' && /^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/.test(c) ? c : '');
  return {
    from: code(o.f) || 'en',
    to: code(o.t),
    items: o.m.slice(0, MAX_ITEMS).filter(Array.isArray).map(([n, v]) => ({ n: Number(n), v: v && typeof v === 'object' && !Array.isArray(v) ? v : {} })),
  };
}
