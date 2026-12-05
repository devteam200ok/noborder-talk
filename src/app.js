// NoBorder Talk: build a trade message from ready-made sentences, send it in
// any chat app, and your partner reads it in their own language. No server,
// no AI, no account: the message travels inside the link (#m=…) and the
// history stays on this device.
import { render, renderParts, encodeMessage, decodeMessage, cleanValues, isComplete, validValue, parseNum, unitSymbol, regionName, currencyName, languageName, formatDate, MAX_ITEMS, MAX_CODE, MEASURED, UNITS_DURATION, UNITS_WEIGHT, UNITS_SIZE, COUNTRIES, CURRENCIES } from './render.js';
import { icon } from './icons.js';

const CFG = JSON.parse(document.getElementById('cfg').textContent);
const LANGS = CFG.langs;
const LANG = Object.fromEntries(LANGS.map((l) => [l.code, l]));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return e;
}

const store = {
  get(k, d) { try { const v = localStorage.getItem(`nbt.${k}`); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`nbt.${k}`, JSON.stringify(v)); } catch { /* private mode or full */ } },
  del(k) { try { localStorage.removeItem(`nbt.${k}`); } catch { /* ignore */ } },
};

// ---------- languages ----------
const dirOf = (c) => (LANG[c] && LANG[c].dir) || 'ltr';
function detect() {
  for (const raw of navigator.languages || [navigator.language || 'en']) {
    const l = String(raw).toLowerCase();
    const base = l.split('-')[0];
    if (base === 'zh') return /hant|-tw|-hk|-mo/.test(l) ? 'zh-Hant' : 'zh-Hans';
    const alias = { no: 'nb', nn: 'nb', tl: 'fil', iw: 'he', in: 'id' }[base] || base;
    if (LANG[alias]) return alias;
  }
  return 'en';
}

const LANG_COUNTRY = { en: ['US', 'GB'], es: ['ES', 'MX'], pt: ['BR', 'PT'], fr: ['FR'], de: ['DE'], it: ['IT'], nl: ['NL'], pl: ['PL'], ro: ['RO'], cs: ['CZ'], hu: ['HU'], el: ['GR'], sv: ['SE'], da: ['DK'], fi: ['FI'], nb: ['NO'], ru: ['RU'], uk: ['UA'], bg: ['BG'], tr: ['TR'], ar: ['SA', 'AE', 'EG'], he: ['IL'], fa: ['IR'], ur: ['PK'], hi: ['IN'], bn: ['BD'], ta: ['IN', 'LK'], te: ['IN'], mr: ['IN'], ne: ['NP'], si: ['LK'], id: ['ID'], ms: ['MY'], fil: ['PH'], th: ['TH'], vi: ['VN'], km: ['KH'], lo: ['LA'], my: ['MM'], 'zh-Hans': ['CN'], 'zh-Hant': ['TW', 'HK'], ja: ['JP'], ko: ['KR'], mn: ['MN'], kk: ['KZ'], uz: ['UZ'], ka: ['GE'], sw: ['KE', 'TZ'], am: ['ET'], ha: ['NG'], yo: ['NG'], zu: ['ZA'] };
const COUNTRY_CURRENCY = { US: 'USD', GB: 'GBP', ES: 'EUR', MX: 'MXN', BR: 'BRL', PT: 'EUR', FR: 'EUR', DE: 'EUR', IT: 'EUR', NL: 'EUR', PL: 'PLN', RO: 'RON', CZ: 'CZK', HU: 'HUF', GR: 'EUR', SE: 'SEK', DK: 'DKK', FI: 'EUR', NO: 'NOK', RU: 'RUB', UA: 'UAH', BG: 'EUR', TR: 'TRY', SA: 'SAR', AE: 'AED', EG: 'EGP', IL: 'ILS', IR: 'IRR', PK: 'PKR', IN: 'INR', BD: 'BDT', LK: 'LKR', NP: 'NPR', ID: 'IDR', MY: 'MYR', PH: 'PHP', TH: 'THB', VN: 'VND', KH: 'KHR', LA: 'LAK', MM: 'MMK', CN: 'CNY', TW: 'TWD', HK: 'HKD', JP: 'JPY', KR: 'KRW', MN: 'MNT', KZ: 'KZT', UZ: 'UZS', GE: 'GEL', KE: 'KES', TZ: 'TZS', ET: 'ETB', NG: 'NGN', ZA: 'ZAR' };

// ---------- data ----------
const D = { phrases: [], byN: new Map(), byId: new Map(), enums: {}, cats: [] };
const PK = {};
const loadJSON = (p) => fetch(`/${p}?v=${CFG.v}`).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });
// Loads language packs. Returns false when one could not be loaded (offline
// and never saved on this device): the caller keeps the previous language.
async function ensure(...codes) {
  let ok = true;
  await Promise.all(codes.filter((c) => c && LANG[c] && !PK[c]).map(async (c) => {
    try { PK[c] = await loadJSON(`lang/${c}.json`); } catch { ok = false; }
  }));
  return ok;
}
// Keeps the pages and language packs in use for offline use (see sw.js).
async function keepOffline() {
  if (!('caches' in window) || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.ready;
    const c = await caches.open('nbt-data');
    const pages = [...new Set([S.me, S.them])].map((x) => (x === 'en' ? '/' : `/${x}/`));
    const data = ['/phrases.json', ...[...new Set(['en', S.me, S.them])].map((x) => `/lang/${x}.json`)];
    await Promise.all([...pages.map(async (u) => { const r = await fetch(u); if (r.ok) await c.put(u, r); }),
      ...data.map(async (u) => { const r = await fetch(`${u}?v=${CFG.v}`); if (r.ok) await c.put(u, r); })]);
  } catch { /* offline or storage full: try again next time */ }
}
const T = (code, key) => (PK[code] && PK[code].ui && PK[code].ui[key]) || (PK.en && PK.en.ui[key]) || key;
const say = (code, it, opts) => render(code, PK[code] || PK.en, PK.en, D.byN.get(it.n), it.v || {}, opts);
const parts = (code, it) => renderParts(code, PK[code] || PK.en, PK.en, D.byN.get(it.n), it.v || {});
const catName = (code, c) => (PK[code] && PK[code].cat && PK[code].cat[c]) || PK.en.cat[c] || c;
const enumName = (code, key) => { const v = (PK[code] && PK[code].enum && PK[code].enum[key]) ?? PK.en.enum[key]; return typeof v === 'object' ? v.name : v; };
const native = (c) => (LANG[c] ? LANG[c].native : c);

// ---------- state ----------
const S = { me: 'en', them: 'en', role: store.get('role', 'all'), cat: '', q: '', msg: [], sent: false, inbox: null };
const saveDraft = () => store.set('draft', { them: S.them, msg: S.msg, sent: S.sent });

// ---------- small UI helpers ----------
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
}
const norm = (s) => String(s).toLocaleLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

function applyUI() {
  const h = document.documentElement;
  h.lang = S.me;
  h.dir = dirOf(S.me);
  document.title = `${T(S.me, 'title')} — ${T(S.me, 'tagline')}`;
  for (const e of $$('[data-ui]')) e.textContent = T(S.me, e.dataset.ui);
  for (const e of $$('[data-ui-ph]')) e.placeholder = T(S.me, e.dataset.uiPh);
  for (const e of $$('[data-ui-label]')) e.setAttribute('aria-label', T(S.me, e.dataset.uiLabel));
  for (const b of $$('[data-role]')) b.setAttribute('aria-pressed', String(b.dataset.role === S.role));
  $('#intro').hidden = !!store.get('seen', false) || !!S.inbox;
}

function fillLangSelects() {
  for (const [sel, val] of [[$('#me'), S.me], [$('#them'), S.them]]) {
    sel.textContent = '';
    for (const l of LANGS) {
      let local = '';
      try { local = languageName(S.me, PK[S.me], l.code); } catch { local = ''; }
      const show = local && local !== l.code && norm(local) !== norm(l.native);
      sel.append(el('option', { value: l.code }, show ? `${l.native} — ${local}` : l.native));
    }
    sel.value = val;
  }
}

// ---------- phrase list ----------
function roleOk(p) { return S.role === 'all' || p.who === 'a' || p.who === S.role; }

function tplNodes(code, p, values) {
  return renderParts(code, PK[code] || PK.en, PK.en, p, values || {}).map((x) => {
    if (!x.type) return x.s;
    if (x.empty) return el('span', { class: 'slot' }, T(code, `v.${x.type}`));
    return el('span', { class: x.type === 'text' ? 'val typed' : 'val', dir: x.type === 'text' ? 'auto' : null, title: x.type === 'text' ? T(code, 'notTranslated') : null }, x.s);
  });
}

function renderCats() {
  const nav = $('#cats');
  nav.textContent = '';
  const chip = (id, label) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(S.cat === id), onclick: () => { S.cat = id; renderCats(); renderList(); } }, label);
  nav.append(chip('', T(S.me, 'both')));
  for (const c of D.cats) nav.append(chip(c, catName(S.me, c)));
}

function renderList() {
  const box = $('#list');
  box.textContent = '';
  const q = norm(S.q.trim());
  let shown = 0;
  for (const c of D.cats) {
    if (S.cat && S.cat !== c && !q) continue;
    const items = D.phrases.filter((p) => p.cat === c && roleOk(p) && (!q || p.idx(q)));
    if (!items.length) continue;
    shown += items.length;
    box.append(el('section', { class: 'cat' },
      el('h2', { class: 'cat-h' }, catName(S.me, c)),
      el('ul', { class: 'phr' }, items.map((p) => el('li', {},
        el('button', { type: 'button', class: 'ph', 'data-n': p.n },
          el('span', { class: 'ph-tx' }, tplNodes(S.me, p)),
          icon(Object.keys(p.vars).length ? 'pencil' : 'plus', 'i ph-ic')))))));
  }
  if (!shown) box.append(el('p', { class: 'none' }, T(S.me, 'noResults')));
}

function indexPhrases() {
  for (const p of D.phrases) {
    let cache = '';
    let key = '';
    p.idx = (q) => {
      const k = `${S.me}|${S.them}`;
      if (key !== k) {
        key = k;
        cache = norm([S.me, S.them, 'en'].map((c) => (PK[c] && PK[c].phrases[p.id]) || '').join(' \u0001 '));
      }
      return cache.includes(q);
    };
  }
}

// ---------- fill dialog ----------
function last(type, d) { return (store.get('last', {}) || {})[type] || d; }
function remember(type, v) { const m = store.get('last', {}) || {}; m[type] = v; store.set('last', m); }

function suggestedCountries() {
  const out = [];
  for (const c of [S.me, S.them]) for (const k of LANG_COUNTRY[c] || []) if (!out.includes(k)) out.push(k);
  return out;
}
function countryOptions() {
  const name = (c) => { try { return regionName(S.me, PK[S.me], c); } catch { return c; } };
  const top = suggestedCountries();
  const rest = COUNTRIES.filter((c) => !top.includes(c)).map((c) => [c, name(c)]).sort((a, b) => a[1].localeCompare(b[1], S.me));
  return { top: top.map((c) => [c, name(c)]), rest };
}
function currencyOptions() {
  const name = (c) => { try { return `${c} · ${currencyName(S.me, PK[S.me], c)}`; } catch { return c; } };
  const top = ['USD', 'EUR'];
  for (const k of suggestedCountries()) { const cur = COUNTRY_CURRENCY[k]; if (cur && !top.includes(cur)) top.push(cur); }
  return { top: top.map((c) => [c, name(c)]), rest: CURRENCIES.filter((c) => !top.includes(c)).map((c) => [c, name(c)]) };
}

function selectEl(id, groups, value, placeholder) {
  const s = el('select', { id });
  if (placeholder) s.append(el('option', { value: '' }, '—'));
  const add = (parent, [v, label]) => parent.append(el('option', { value: v }, label));
  if (Array.isArray(groups)) groups.forEach((o) => add(s, o));
  else {
    groups.top.forEach((o) => add(s, o));
    if (groups.top.length) s.append(el('option', { disabled: true, value: '' }, '──────────'));
    groups.rest.forEach((o) => add(s, o));
  }
  s.value = value ?? '';
  return s;
}
function numEl(id, value, mode = 'decimal', label) {
  return el('input', { id, type: 'text', inputmode: mode, autocomplete: 'off', enterkeyhint: 'done', value: value ?? '', 'aria-label': label || null, class: 'num' });
}
// A number put back into an input field, written the way parseNum reads it
// in this language ("0,125" in German, never "0.125", which reads as 125).
const shownNum = (n) => {
  if (typeof n !== 'number') return '';
  try { return new Intl.NumberFormat(S.me, { useGrouping: false, maximumFractionDigits: 6 }).format(n); } catch { return String(n); }
};

function fieldFor(name, type, vals, upd) {
  const id = `f_${name}`;
  const label = T(S.me, `v.${type}`);
  const set = (v) => { if (v === undefined) delete vals[name]; else vals[name] = v; upd(); };
  const cur = vals[name];
  const pos = (s) => { const n = parseNum(s, S.me); return n > 0 ? n : NaN; };

  const ENUM = ['color', 'material', 'incoterm', 'pay', 'ship', 'doc'];
  if (ENUM.includes(type)) {
    const fs = el('fieldset', { class: `fld opts-${type}` }, el('legend', {}, label));
    const box = el('div', { class: 'opts' });
    for (const k of D.enums[type]) {
      const input = el('input', { type: 'radio', name: id, value: k, checked: cur === k });
      input.addEventListener('change', () => set(k));
      box.append(el('label', { class: 'opt' }, input, el('span', {}, type === 'color' ? el('i', { class: `sw sw-${k}`, 'aria-hidden': 'true' }) : null, enumName(S.me, `${type}.${k}`))));
    }
    fs.append(box);
    return fs;
  }

  const wrap = el('div', { class: 'fld' }, el('label', { for: id }, label));
  const row = el('div', { class: 'row' });
  wrap.append(row);
  switch (type) {
    case 'qty': {
      const n = numEl(id, cur ? shownNum(cur[0]) : '', 'decimal');
      const u = selectEl(`${id}_u`, D.enums.unit.map((k) => [k, enumName(S.me, `unit.${k}`)]), cur ? cur[1] : last('unit', 'piece'));
      u.setAttribute('aria-label', T(S.me, 'v.unit'));
      // Pieces, sets, boxes … are whole numbers; kilograms and meters may have decimals.
      const sync = () => { const x = parseNum(n.value, S.me, !MEASURED.includes(u.value)); set(x > 0 ? [x, u.value] : undefined); };
      n.addEventListener('input', sync);
      u.addEventListener('change', () => { remember('unit', u.value); sync(); });
      row.append(n, u);
      break;
    }
    case 'unit': {
      const u = selectEl(id, D.enums.unit.map((k) => [k, enumName(S.me, `unit.${k}`)]), cur || last('unit', 'piece'));
      u.addEventListener('change', () => { remember('unit', u.value); set(u.value); });
      row.append(u);
      if (!cur) vals[name] = u.value;
      break;
    }
    case 'money': {
      const n = numEl(id, cur ? shownNum(cur[0]) : '', 'decimal');
      const c = selectEl(`${id}_c`, currencyOptions(), cur ? cur[1] : last('currency', 'USD'));
      c.setAttribute('aria-label', T(S.me, 'v.currency'));
      const sync = () => { const x = parseNum(n.value, S.me); set(x >= 0 && c.value ? [x, c.value] : undefined); };
      n.addEventListener('input', sync);
      c.addEventListener('change', () => { remember('currency', c.value); sync(); });
      row.append(n, c);
      break;
    }
    case 'percent': {
      const n = numEl(id, cur !== undefined ? shownNum(cur) : '', 'decimal');
      n.addEventListener('input', () => { const x = parseNum(n.value, S.me); set(x > 0 && x <= 100 ? x : undefined); });
      row.append(n, el('span', { class: 'suffix' }, '%'));
      break;
    }
    case 'date': {
      const d = el('input', { id, type: 'date', value: cur || '' });
      d.addEventListener('input', () => set(d.value || undefined));
      row.append(d);
      break;
    }
    case 'duration': {
      const n = numEl(id, cur ? shownNum(cur[0]) : '', 'numeric');
      const u = selectEl(`${id}_u`, UNITS_DURATION.map((k) => [k, T(S.me, `d.${k}`)]), cur ? cur[1] : last('duration', 'week'));
      u.setAttribute('aria-label', label);
      const sync = () => { const x = pos(n.value); set(x > 0 ? [x, u.value] : undefined); };
      n.addEventListener('input', sync);
      u.addEventListener('change', () => { remember('duration', u.value); sync(); });
      row.append(n, u);
      break;
    }
    case 'weight': {
      const n = numEl(id, cur ? shownNum(cur[0]) : '', 'decimal');
      const u = selectEl(`${id}_u`, UNITS_WEIGHT.map((k) => [k, unitSymbol(S.me, k, PK[S.me])]), cur ? cur[1] : last('weight', 'kilogram'));
      u.setAttribute('aria-label', label);
      const sync = () => { const x = pos(n.value); set(x > 0 ? [x, u.value] : undefined); };
      n.addEventListener('input', sync);
      u.addEventListener('change', () => { remember('weight', u.value); sync(); });
      row.append(n, u);
      break;
    }
    case 'size': {
      const l = numEl(id, cur ? shownNum(cur[0]) : '', 'decimal', T(S.me, 'size.l'));
      const w = numEl(`${id}_w`, cur ? shownNum(cur[1]) : '', 'decimal', T(S.me, 'size.w'));
      const h = numEl(`${id}_h`, cur ? shownNum(cur[2]) : '', 'decimal', T(S.me, 'size.h'));
      l.placeholder = T(S.me, 'size.l'); w.placeholder = T(S.me, 'size.w'); h.placeholder = T(S.me, 'size.h');
      const u = selectEl(`${id}_u`, UNITS_SIZE.map((k) => [k, unitSymbol(S.me, k, PK[S.me])]), cur ? cur[3] : last('size', 'centimeter'));
      u.setAttribute('aria-label', label);
      const sync = () => {
        const a = pos(l.value); const b = pos(w.value); const c = h.value.trim() ? pos(h.value) : null;
        set(a > 0 && b > 0 && (c === null || c > 0) ? [a, b, c, u.value] : undefined);
      };
      for (const x of [l, w, h]) x.addEventListener('input', sync);
      u.addEventListener('change', () => { remember('size', u.value); sync(); });
      row.classList.add('row-size');
      row.append(l, el('span', { class: 'times', 'aria-hidden': 'true' }, '×'), w, el('span', { class: 'times', 'aria-hidden': 'true' }, '×'), h, u);
      break;
    }
    case 'country': {
      const s = selectEl(id, countryOptions(), cur || '', true);
      s.addEventListener('change', () => set(s.value || undefined));
      row.append(s);
      break;
    }
    case 'currency': {
      const s = selectEl(id, currencyOptions(), cur || last('currency', 'USD'));
      s.addEventListener('change', () => { remember('currency', s.value); set(s.value); });
      row.append(s);
      if (!cur) vals[name] = s.value;
      break;
    }
    default: {
      const t = el('input', { id, type: 'text', maxlength: '200', autocomplete: 'off', value: cur || '', dir: 'auto' });
      t.addEventListener('input', () => set(t.value.trim() ? t.value.trim() : undefined));
      row.append(t);
      wrap.append(el('p', { class: 'hint' }, T(S.me, 'notTranslated')));
    }
  }
  return wrap;
}

let fillCtx = null;
function openFill(p, values, done, isEdit = false) {
  const dlg = $('#fill');
  const vals = values ? JSON.parse(JSON.stringify(values)) : {};
  const box = $('#fillFields');
  box.textContent = '';
  $('#fillErr').hidden = true;
  const pvMe = $('#pvMe');
  const pvThem = $('#pvThem');
  const upd = () => {
    pvMe.textContent = '';
    pvMe.append(...tplNodes(S.me, p, vals));
    pvMe.lang = S.me; pvMe.dir = dirOf(S.me);
    pvThem.textContent = render(S.them, PK[S.them] || PK.en, PK.en, p, vals);
    pvThem.lang = S.them; pvThem.dir = dirOf(S.them);
    $('#pvThemWrap').hidden = S.them === S.me;
    $('#fillErr').hidden = true;
  };
  for (const [name, type] of Object.entries(p.vars)) box.append(fieldFor(name, type, vals, upd));
  upd();
  $('#fillOk').textContent = T(S.me, isEdit ? 'done' : 'add');
  fillCtx = { p, vals, done };
  dlg.showModal();
  const first = box.querySelector('input:not([type=radio]), select, input[type=radio]');
  if (first && matchMedia('(pointer: fine)').matches) first.focus();
}

function onFillSubmit(e) {
  const btn = e.submitter;
  // Enter in a field submits with "Add" (the only submit button); Cancel is a plain button.
  if (!fillCtx || (btn && btn.value !== 'ok')) { fillCtx = null; return; }
  const { p, vals, done } = fillCtx;
  if (!isComplete(p, vals, D.enums)) {
    e.preventDefault();
    const err = $('#fillErr');
    err.textContent = T(S.me, 'fill');
    err.hidden = false;
    return;
  }
  fillCtx = null;
  done(cleanValues(p, vals, D.enums));
}

// ---------- message ----------
function choose(n, prefill) {
  const p = D.byN.get(n);
  if (!p) return;
  if (Object.keys(p.vars).length) openFill(p, prefill || null, (v) => addItem({ n, v }));
  else addItem({ n, v: {} });
}

function addItem(it) {
  if (S.sent) { S.msg = []; S.sent = false; }
  const next = [...S.msg, it];
  if (next.length > MAX_ITEMS || encodeMessage({ from: S.me, to: S.them, items: next }).length > MAX_CODE) { toast(T(S.me, 'tooLong')); return; }
  S.msg.push(it);
  saveDraft();
  renderMsg();
  toast(`✓ ${say(S.me, it)}`);
  const bar = $('#barBtn');
  bar.classList.remove('bump');
  void bar.offsetWidth;
  bar.classList.add('bump');
}

function speakable(code) { return !!voiceFor(code); }

function renderMsg() {
  const ol = $('#msg');
  ol.textContent = '';
  const two = S.them !== S.me;
  S.msg.forEach((it, i) => {
    const p = D.byN.get(it.n);
    if (!p) return;
    const hasVars = Object.keys(p.vars).length > 0;
    ol.append(el('li', { class: 'mi' },
      el('div', { class: 'mi-tx' },
        el('p', { class: 'mi-me', lang: S.me, dir: dirOf(S.me) }, tplNodes(S.me, p, it.v)),
        two ? el('p', { class: 'mi-them', lang: S.them, dir: dirOf(S.them) }, say(S.them, it)) : null),
      el('div', { class: 'mi-act' },
        speakable(S.them) ? el('button', { type: 'button', class: 'icon-btn', 'aria-label': T(S.me, 'listen'), onclick: () => speak(say(S.them, it), S.them) }, icon('volume')) : null,
        hasVars ? el('button', { type: 'button', class: 'icon-btn', 'aria-label': T(S.me, 'edit'), onclick: () => openFill(p, it.v, (v) => { it.v = v; S.sent = false; saveDraft(); renderMsg(); }, true) }, icon('pencil')) : null,
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': T(S.me, 'remove'), onclick: () => { S.msg.splice(i, 1); S.sent = false; saveDraft(); renderMsg(); } }, icon('x')))));
  });
  const n = S.msg.length;
  $('#count').textContent = String(n);
  $('#barCount').textContent = String(n);
  $('#empty').hidden = n > 0;
  $('#send').hidden = n === 0;
  $('#legend').hidden = n === 0 || !two;
  $('#lgMe').textContent = `${T(S.me, 'youSend')} · ${native(S.me)}`;
  $('#lgThem').textContent = `${T(S.me, 'theySee')} · ${native(S.them)}`;
  $('#bar').hidden = n === 0;
  $('#sentNote').hidden = !S.sent || n === 0;
  $('#shareBtn').hidden = !navigator.share;
  if (n) updateLinks();
}

function sharePayload() {
  const code = encodeMessage({ from: S.me, to: S.them, items: S.msg });
  const link = `${location.origin}${S.them === 'en' ? '/' : `/${S.them}/`}#m=${code}`;
  const iso = { isolate: true };
  let body = S.msg.map((it) => say(S.them, it, iso)).join('\n');
  if (S.them !== S.me) body += `\n\n(${native(S.me)})\n${S.msg.map((it) => say(S.me, it, iso)).join('\n')}`;
  const label = T(S.them, 'openLink');
  return { body, link, label, text: `${body}\n\n${label}: ${link}` };
}

function updateLinks() {
  const { text, body, link, label } = sharePayload();
  const enc = encodeURIComponent;
  $('#waBtn').href = `https://wa.me/?text=${enc(text)}`;
  $('#tgBtn').href = `https://t.me/share/url?url=${enc(link)}&text=${enc(`${body}\n\n${label} ↑`)}`;
  $('#lnBtn').href = `https://line.me/R/share?text=${enc(text)}`;
  $('#mailBtn').href = `mailto:?subject=${enc(T(S.them, 'shareTitle'))}&body=${enc(text)}`;
  $('#smsBtn').href = `sms:?&body=${enc(text)}`;
}

function markSent() {
  record({ d: 'out', f: S.me, t: S.them, m: S.msg.map((it) => [it.n, it.v]) });
  S.sent = true;
  store.set('seen', true);
  saveDraft();
  renderMsg();
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const ta = el('textarea', { readonly: true, class: 'vh' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

async function doShare() {
  const { text } = sharePayload();
  try {
    await navigator.share({ text });
    markSent();
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    if (await copyText(text)) { toast(T(S.me, 'copied')); markSent(); }
  }
}
async function doCopy() {
  const { text } = sharePayload();
  if (await copyText(text)) { toast(T(S.me, 'copied')); markSent(); }
}

function openSheet(open) {
  $('#compose').classList.toggle('open', open);
  $('#scrim').hidden = !open;
  document.body.classList.toggle('sheet-open', open);
  if (open) $('#composeClose').focus({ preventScroll: true });
}

// ---------- received messages ----------
// The message code leaves the address bar at once (so nothing else on the page
// can see it) but stays in this tab until the message has been shown, so a
// failed load can be retried with a reload.
function readHash() {
  const m = /^#m=([A-Za-z0-9_-]+)$/.exec(location.hash);
  let code = m ? m[1] : '';
  if (m) {
    history.replaceState(null, '', location.pathname);
    try { sessionStorage.setItem('nbt.pending', code); } catch { /* private mode */ }
  } else {
    try { code = sessionStorage.getItem('nbt.pending') || ''; } catch { code = ''; }
  }
  if (!code) return null;
  try { return decodeMessage(code); } catch { try { sessionStorage.removeItem('nbt.pending'); } catch { /* ignore */ } return null; }
}
const shown = () => { try { sessionStorage.removeItem('nbt.pending'); } catch { /* ignore */ } };
// The partner of a received message: its sender, or, when I open a link I sent
// myself, the person I sent it to.
const partnerOf = (m) => (m.from === S.me && LANG[m.to] ? m.to : m.from);
// Links from shops: #to=km opens the app with the partner's language chosen.
function readTo() {
  const m = /^#to=([A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?)$/.exec(location.hash);
  if (!m) return '';
  history.replaceState(null, '', location.pathname);
  return LANG[m[1]] ? m[1] : '';
}

// A reply often repeats the numbers of the question ("Can you make 20 by 1 May?"
// → "Yes, we can make 20 by 1 May."), so start the reply with them.
function prefillFrom(p, items) {
  const out = {};
  for (const [name, type] of Object.entries(p.vars)) {
    for (const it of items) {
      const src = D.byN.get(it.n);
      const hit = Object.entries(src.vars).find(([nm, t]) => t === type && it.v[nm] !== undefined);
      if (hit) { out[name] = it.v[hit[0]]; break; }
    }
  }
  return out;
}

function showInbox(m, save = true) {
  const items = m.items.filter((it) => D.byN.has(it.n)).map((it) => ({ n: it.n, v: cleanValues(D.byN.get(it.n), it.v, D.enums) }));
  const box = $('#inbox');
  if (!items.length) { box.hidden = true; S.inbox = null; return; }
  S.inbox = { from: m.from, to: m.to, items };
  if (save) record({ d: 'in', f: m.from, t: m.to, m: items.map((it) => [it.n, it.v]) });
  box.textContent = '';
  const two = m.from !== S.me && PK[m.from];
  const allText = items.map((it) => say(S.me, it)).join('\n');
  box.append(...[
    el('div', { class: 'inbox-hd' },
      el('div', { class: 'inbox-t' },
        el('h2', {}, icon('inbox'), T(S.me, 'received')),
        el('p', { class: 'pair' }, `${native(m.from)} ${dirOf(S.me) === 'rtl' ? '←' : '→'} ${native(S.me)}`)),
      el('button', { type: 'button', class: 'icon-btn', 'aria-label': T(S.me, 'done'), onclick: () => { S.inbox = null; box.hidden = true; applyUI(); } }, icon('x'))),
    el('ol', { class: 'bubbles' }, items.map((it) => el('li', { class: 'bubble' },
      el('p', { class: 'b-me', lang: S.me, dir: dirOf(S.me) }, tplNodes(S.me, D.byN.get(it.n), it.v)),
      two ? el('p', { class: 'b-orig', lang: m.from, dir: dirOf(m.from) }, el('span', { class: 'b-lab' }, `${T(S.me, 'original')}:`), ' ', say(m.from, it)) : null))),
    speakable(S.me) ? el('button', { type: 'button', class: 'btn btn-small', onclick: () => speak(allText, S.me) }, icon('volume'), T(S.me, 'listen')) : null,
  ].filter(Boolean));

  const seen = new Set();
  const sugg = [];
  for (const it of items) for (const id of D.byN.get(it.n).replies) {
    const p = D.byId.get(id);
    if (p && !seen.has(p.n)) { seen.add(p.n); sugg.push(p); }
  }
  for (const id of ['greet.thanks', 'greet.wait', 'greet.not_understand']) {
    const p = D.byId.get(id);
    if (p && !seen.has(p.n) && sugg.length < 8) { seen.add(p.n); sugg.push(p); }
  }
  box.append(el('h3', { class: 'sugg-h' }, icon('reply'), T(S.me, 'suggested')),
    el('div', { class: 'replies' }, sugg.map((p) => el('button', { type: 'button', class: 'reply', onclick: () => choose(p.n, prefillFrom(p, items)) },
      el('span', {}, tplNodes(S.me, p)), icon(Object.keys(p.vars).length ? 'pencil' : 'plus', 'i ph-ic')))));
  box.hidden = false;
  applyUI();
}

// ---------- history (this device only) ----------
function record(entry) {
  const list = store.get('hist', []) || [];
  const key = JSON.stringify([entry.d, entry.f, entry.t, entry.m]);
  const rest = list.filter((x) => JSON.stringify([x.d, x.f, x.t, x.m]) !== key);
  rest.unshift({ ...entry, at: Date.now() });
  store.set('hist', rest.slice(0, 60));
}

function openHistory() {
  const dlg = $('#hist');
  const box = $('#histList');
  box.textContent = '';
  const list = (store.get('hist', []) || []).filter((h) => Array.isArray(h.m));
  $('#histClear').hidden = !list.length;
  if (!list.length) box.append(el('p', { class: 'none' }, T(S.me, 'noHistory')));
  const when = (t) => {
    const d = new Date(t);
    const p2 = (n) => String(n).padStart(2, '0');
    return `${formatDate(S.me, PK[S.me], `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };
  for (const h of list) {
    const items = h.m.map(([n, v]) => ({ n, v: v || {} })).filter((it) => D.byN.has(it.n));
    if (!items.length) continue;
    const out = h.d === 'out';
    box.append(el('button', { type: 'button', class: `hist-it ${out ? 'out' : 'in'}`, onclick: async () => {
      dlg.close();
      if (out) {
        S.them = LANG[h.t] ? h.t : S.them;
        await ensure(S.them);
        S.msg = items; S.sent = false; saveDraft(); fillLangSelects(); renderMsg(); openSheet(true);
      } else {
        S.them = LANG[h.f] ? h.f : S.them;
        await ensure(S.them);
        fillLangSelects(); renderMsg(); showInbox({ from: h.f, to: h.t, items }, false);
        scrollTo({ top: 0, behavior: 'smooth' });
      }
    } },
    el('span', { class: 'hist-meta' }, icon(out ? 'arrowOut' : 'arrowIn'), `${T(S.me, out ? 'sent' : 'received')} · ${native(out ? h.t : h.f)} · ${when(h.at)}`),
    el('span', { class: 'hist-tx' }, items.map((it) => say(S.me, it)).join(' '))));
  }
  dlg.showModal();
}

// ---------- printable phrase list ----------
function showPrint(on) {
  const v = $('#printv');
  if (!on) { v.hidden = true; document.body.classList.remove('printing'); return; }
  v.textContent = '';
  const two = S.them !== S.me;
  v.append(el('div', { class: 'pr-tools' },
    el('button', { type: 'button', class: 'btn', onclick: () => { history.replaceState(null, '', location.pathname); showPrint(false); } }, icon('x'), T(S.me, 'done')),
    el('button', { type: 'button', class: 'btn btn-primary', onclick: () => print() }, icon('printer'), T(S.me, 'print'))),
  el('h1', {}, `NoBorder Talk · ${native(S.me)}${two ? ` ↔ ${native(S.them)}` : ''}`));
  for (const c of D.cats) {
    v.append(el('h2', {}, catName(S.me, c), two ? ` · ${catName(S.them, c)}` : ''));
    v.append(el('table', {}, el('tbody', {}, D.phrases.filter((p) => p.cat === c).map((p) => el('tr', {},
      el('td', { class: 'pr-n' }, String(p.n)),
      el('td', { lang: S.me, dir: dirOf(S.me) }, tplNodes(S.me, p)),
      two ? el('td', { lang: S.them, dir: dirOf(S.them) }, tplNodes(S.them, p)) : null)))));
  }
  v.append(el('p', { class: 'pr-foot' }, `${location.host} · ${T(S.me, 'photoTip')}`));
  v.hidden = false;
  document.body.classList.add('printing');
  scrollTo(0, 0);
}

// ---------- listen (device voices) ----------
let voices = [];
function loadVoices() { try { voices = speechSynthesis.getVoices() || []; } catch { voices = []; } }
function voiceFor(code) {
  if (!voices.length) return null;
  const want = ({ 'zh-Hans': 'zh-cn', 'zh-Hant': 'zh-tw' }[code] || code).toLowerCase();
  const base = want.split('-')[0];
  const alt = { fil: ['tl', 'fil'], nb: ['nb', 'no', 'nn'], he: ['he', 'iw'], id: ['id', 'in'] }[base] || [base];
  const lang = (v) => v.lang.toLowerCase().replace('_', '-');
  return voices.find((v) => lang(v) === want) || voices.find((v) => lang(v).startsWith(`${want}-`)) || voices.find((v) => alt.includes(lang(v).split('-')[0])) || null;
}
function speak(text, code) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = voiceFor(code);
    if (v) { u.voice = v; u.lang = v.lang; }
    u.rate = 0.9;
    speechSynthesis.speak(u);
  } catch { /* no speech */ }
}

// ---------- start ----------
async function setMe(code) {
  if (!LANG[code]) return;
  if (!(await ensure(code))) { toast(T(S.me, 'langOffline')); fillLangSelects(); return; }
  S.me = code;
  store.set('me', code);
  history.replaceState(null, '', code === 'en' ? '/' : `/${code}/`);
  refresh();
  keepOffline();
}
async function setThem(code) {
  if (!LANG[code]) return;
  if (!(await ensure(code))) { toast(T(S.me, 'langOffline')); fillLangSelects(); return; }
  S.them = code;
  store.set('them', code);
  S.sent = false;
  saveDraft();
  refresh();
  keepOffline();
}
function refresh() {
  applyUI();
  fillLangSelects();
  renderCats();
  renderList();
  renderMsg();
  if (S.inbox) showInbox(S.inbox, false);
  if (!$('#printv').hidden) showPrint(true);
}

async function onHash() {
  if (location.hash === '#print') { showPrint(true); return; }
  const to = readTo();
  if (to) { await setThem(to); return; }
  const m = readHash();
  if (!m) return;
  const partner = partnerOf(m);
  if (LANG[partner] && partner !== S.me && (await ensure(partner, m.from))) { S.them = partner; store.set('them', partner); }
  refresh();
  showInbox(m);
  shown();
  scrollTo({ top: 0, behavior: 'smooth' });
}

async function start() {
  const presetThem = readTo();
  const incoming = readHash();
  const saved = store.get('me', null);
  // The language in the address (/km/), not the page's own: offline, a saved
  // copy of another page may be shown for this address.
  const seg = decodeURIComponent(location.pathname.split('/')[1] || '');
  const page = LANG[seg] ? seg : 'en';
  const explicit = location.pathname !== '/' && !!LANG[seg];
  if (incoming) S.me = saved && LANG[saved] ? saved : (LANG[incoming.to] ? incoming.to : (explicit ? page : detect()));
  else S.me = explicit ? page : (saved && LANG[saved] ? saved : detect());
  const draft = store.get('draft', null);
  const fromLink = incoming ? partnerOf(incoming) : '';
  S.them = fromLink && LANG[fromLink] && fromLink !== S.me ? fromLink : (presetThem || (LANG[store.get('them', '')] ? store.get('them', '') : (draft && LANG[draft.them] ? draft.them : 'en')));
  if (presetThem) store.set('them', presetThem);

  const [data] = await Promise.all([loadJSON('phrases.json'), ensure('en')]);
  D.phrases = data.phrases;
  D.enums = data.enums;
  D.cats = data.categories;
  for (const p of D.phrases) { D.byN.set(p.n, p); D.byId.set(p.id, p); }
  indexPhrases();
  // A language that is not on this device and cannot be loaded (offline): say so, use English.
  if (!(await ensure(S.me))) { S.me = 'en'; toast(T('en', 'langOffline')); }
  if (!(await ensure(S.them))) S.them = 'en';
  if (incoming) await ensure(incoming.from);
  if (draft && Array.isArray(draft.msg)) {
    S.msg = draft.msg.filter((it) => it && D.byN.has(it.n)).map((it) => ({ n: it.n, v: cleanValues(D.byN.get(it.n), it.v, D.enums) })).slice(0, MAX_ITEMS);
    S.sent = !!draft.sent;
  }
  if (incoming && S.them !== S.me) store.set('them', S.them);
  // Remember the language this person uses, so a link they sent themselves opens on their side.
  store.set('me', S.me);
  // Keep the address in step with the language shown, so a reload keeps it.
  const path = S.me === 'en' ? '/' : `/${S.me}/`;
  if (location.pathname !== path) history.replaceState(null, '', path + (location.hash === '#print' ? '#print' : ''));
  refresh();
  if (incoming) { showInbox(incoming); shown(); }
  if (location.hash === '#print') showPrint(true);
  bind();
  document.body.classList.add('ready');
  keepOffline();
}

function bind() {
  $('#me').addEventListener('change', (e) => setMe(e.target.value));
  $('#them').addEventListener('change', (e) => setThem(e.target.value));
  $('#swap').addEventListener('click', async () => {
    const a = S.me; const b = S.them;
    if (!(await ensure(a, b))) { toast(T(S.me, 'langOffline')); return; }
    S.me = b; S.them = a;
    store.set('me', b); store.set('them', a);
    history.replaceState(null, '', b === 'en' ? '/' : `/${b}/`);
    refresh();
  });
  for (const b of $$('[data-role]')) b.addEventListener('click', () => { S.role = b.dataset.role; store.set('role', S.role); applyUI(); renderList(); });
  let qt;
  $('#q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { S.q = e.target.value; renderList(); }, 120); });
  $('#list').addEventListener('click', (e) => { const b = e.target.closest('.ph'); if (b) choose(Number(b.dataset.n)); });
  $('#fillForm').addEventListener('submit', onFillSubmit);
  $('#fillCancel').addEventListener('click', () => $('#fill').close('cancel'));
  $('#fill').addEventListener('close', () => { fillCtx = null; });
  $('#barBtn').addEventListener('click', () => openSheet(true));
  $('#composeClose').addEventListener('click', () => openSheet(false));
  $('#scrim').addEventListener('click', () => openSheet(false));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#compose').classList.contains('open')) openSheet(false); });
  $('#shareBtn').addEventListener('click', doShare);
  $('#copyBtn').addEventListener('click', doCopy);
  for (const a of $$('#apps a')) a.addEventListener('click', () => setTimeout(markSent, 300));
  $('#clearBtn').addEventListener('click', () => { S.msg = []; S.sent = false; saveDraft(); renderMsg(); openSheet(false); });
  $('#histBtn').addEventListener('click', openHistory);
  $('#histClear').addEventListener('click', () => { store.del('hist'); $('#hist').close(); });
  $('#histClose').addEventListener('click', () => $('#hist').close());
  $('#printLink').addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', `${location.pathname}#print`); showPrint(true); });
  addEventListener('hashchange', onHash);
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.addEventListener('voiceschanged', () => { loadVoices(); renderMsg(); if (S.inbox) showInbox(S.inbox, false); });
  }
  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
  $('#installBtn').addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    try { await deferred.userChoice; } catch { /* ignore */ }
    deferred = null;
    $('#installBtn').hidden = true;
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

start().catch((err) => {
  console.error(err);
  const box = $('#list');
  if (box) box.textContent = 'NoBorder Talk could not load. Please check your connection and reload the page.';
});
