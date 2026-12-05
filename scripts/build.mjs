#!/usr/bin/env node
// Builds NoBorder Talk into dist/: one page per language, the app files, the
// phrasebook data, a service worker for offline use, and the downloadable
// phrasebook (JSON, CSV, ZIP). No dependencies.
//   node scripts/build.mjs
//   TALK_URL=https://talk.example.org node scripts/build.mjs   (your own address)
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { svg } from '../src/icons.js';
import { LANGUAGES } from '../src/render.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const ORIGIN = (process.env.TALK_URL || 'https://talk.nobordermarket.org').replace(/\/$/, '');
const SITE = 'https://www.nobordermarket.org';
const REPO = 'https://github.com/devteam200ok/noborder-talk';

const ORDER = LANGUAGES;

const read = (p) => readFileSync(join(root, p), 'utf8');
const readJSON = (p) => JSON.parse(read(p));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const data = readJSON('data/phrases.json');
const langDir = join(root, 'data', 'lang');
const available = new Set(readdirSync(langDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
if (!available.has('en')) throw new Error('data/lang/en.json is missing.');
const codes = [...ORDER.filter((c) => available.has(c)), ...[...available].filter((c) => !ORDER.includes(c)).sort()];
const packs = Object.fromEntries(codes.map((c) => [c, readJSON(`data/lang/${c}.json`)]));
const en = packs.en;
const langs = codes.map((c) => ({ code: c, name: packs[c]._meta.name, native: packs[c]._meta.native, dir: packs[c]._meta.dir === 'rtl' ? 'rtl' : 'ltr' }));
const ui = (c, k) => (packs[c].ui && packs[c].ui[k]) || en.ui[k] || k;
const pathOf = (c) => (c === 'en' ? '/' : `/${c}/`);

// One version for every cached file: changes when any input changes.
const srcFiles = ['src/app.js', 'src/render.js', 'src/icons.js', 'src/app.css', 'src/sw.js', 'data/phrases.json', 'package.json', 'scripts/build.mjs', ...codes.map((c) => `data/lang/${c}.json`), ...codes.filter((c) => existsSync(join(root, 'data', 'intl', `${c}.json`))).map((c) => `data/intl/${c}.json`)];
const BUILD = createHash('sha256').update(srcFiles.map((f) => read(f)).join('\u0000')).digest('hex').slice(0, 10);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'lang'), { recursive: true });
mkdirSync(join(out, 'downloads'), { recursive: true });
const write = (p, s) => { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), s); };

// ---------- app files ----------
const v = `?v=${BUILD}`;
write('app.js', read('src/app.js').replace("from './render.js'", `from './render.js${v}'`).replace("from './icons.js'", `from './icons.js${v}'`));
write('render.js', read('src/render.js'));
write('icons.js', read('src/icons.js'));
write('app.css', read('src/app.css'));
write('phrases.json', JSON.stringify({ version: data.version, categories: data.categories, enums: data.enums, phrases: data.phrases }));
// Each pack gets the CLDR locale data for writing values (data/intl, see scripts/intl.mjs).
const intlOf = (c) => { try { return JSON.parse(read(`data/intl/${c}.json`)); } catch { return null; } };
for (const c of codes) {
  const intl = intlOf(c);
  if (!intl) console.warn(`  data/intl/${c}.json is missing: run node scripts/intl.mjs`);
  write(`lang/${c}.json`, JSON.stringify(intl ? { ...packs[c], _intl: intl } : packs[c]));
}
for (const f of readdirSync(join(root, 'static'))) copyFileSync(join(root, 'static', f), join(out, f));

const shell = ['/', `/app.css${v}`, `/app.js${v}`, `/render.js${v}`, `/icons.js${v}`, `/phrases.json${v}`, `/lang/en.json${v}`, '/icon.svg', '/manifest.webmanifest'];
write('sw.js', read('src/sw.js').replace('__BUILD__', BUILD).replace('__SHELL__', JSON.stringify(shell)));

write('manifest.webmanifest', JSON.stringify({
  name: 'NoBorder Talk',
  short_name: 'NoBorder Talk',
  description: en.ui.tagline,
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#f4f7f6',
  theme_color: '#0f766e',
  categories: ['business', 'productivity', 'utilities'],
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
  ],
}, null, 2));

// ---------- pages ----------
const logo = read('static/icon.svg').replace('<svg ', '<svg aria-hidden="true" focusable="false" ');
const langOptions = (c, selected) => {
  const names = (intlOf(c) || {}).lang || {};
  return langs.map((l) => {
    const local = names[l.code] || '';
    const show = local && local !== l.code && local.toLowerCase() !== l.native.toLowerCase();
    return `<option value="${l.code}"${l.code === selected ? ' selected' : ''}>${esc(show ? `${l.native} — ${local}` : l.native)}</option>`;
  }).join('');
};

function page(c) {
  const L = langs.find((l) => l.code === c);
  const t = (k) => esc(ui(c, k));
  const url = `${ORIGIN}${pathOf(c)}`;
  const cfg = { v: BUILD, page: c, version: pkg.version, langs };
  const ld = { '@context': 'https://schema.org', '@type': 'WebApplication', name: 'NoBorder Talk', url, description: ui(c, 'intro'), applicationCategory: 'BusinessApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, inLanguage: codes, license: 'https://opensource.org/licenses/MIT', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@type': 'Organization', name: 'NoBorder Market', url: SITE } };
  return `<!doctype html>
<html lang="${c}" dir="${L.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${t('title')} — ${t('tagline')}</title>
<meta name="description" content="${t('intro')}">
<link rel="canonical" href="${url}">
${langs.map((l) => `<link rel="alternate" hreflang="${l.code}" href="${ORIGIN}${pathOf(l.code)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${ORIGIN}/">
<meta name="theme-color" content="#0f766e">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icon-180.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="NoBorder Talk">
<meta property="og:title" content="${t('title')} — ${t('tagline')}">
<meta property="og:description" content="${t('intro')}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${ORIGIN}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/app.css${v}">
<script type="module" src="/app.js${v}"></script>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<a class="vh" href="#browse" data-ui="skip">${t('skip')}</a>
<header class="top">
  <a class="logo" href="${pathOf(c)}">${logo}<span>NoBorder Talk</span></a>
  <button type="button" class="icon-btn install" id="installBtn" hidden>${svg('download')}<span data-ui="install">${t('install')}</span></button>
  <button type="button" class="icon-btn" id="histBtn" data-ui-label="history" aria-label="${t('history')}">${svg('history')}</button>
</header>
<div class="layout">
<main id="main">
  <section class="intro" id="intro">
    <h1 data-ui="tagline">${t('tagline')}</h1>
    <p data-ui="intro">${t('intro')}</p>
  </section>
  <section class="langs">
    <label class="lang"><span data-ui="myLang">${t('myLang')}</span><select id="me">${langOptions(c, c)}</select></label>
    <button type="button" class="icon-btn swap" id="swap" data-ui-label="swap" aria-label="${t('swap')}">${svg('swap')}</button>
    <label class="lang"><span data-ui="theirLang">${t('theirLang')}</span><select id="them">${langOptions(c, 'en')}</select></label>
  </section>
  <section class="inbox" id="inbox" hidden aria-live="polite"></section>
  <section class="browse" id="browse">
    <div class="tools">
      <div class="seg" role="group" aria-labelledby="roleL">
        <span class="seg-l" id="roleL" data-ui="iam">${t('iam')}</span>
        <button type="button" data-role="b" aria-pressed="false" data-ui="buyer">${t('buyer')}</button>
        <button type="button" data-role="s" aria-pressed="false" data-ui="seller">${t('seller')}</button>
        <button type="button" data-role="all" aria-pressed="true" data-ui="both">${t('both')}</button>
      </div>
      <label class="search"><span class="vh" data-ui="search">${t('search')}</span>${svg('search')}<input type="search" id="q" data-ui-ph="search" placeholder="${t('search')}" autocomplete="off" enterkeyhint="search"></label>
    </div>
    <nav class="cats" id="cats" data-ui-label="categories" aria-label="${t('categories')}"></nav>
    <div class="list" id="list"></div>
    <noscript><p class="none" data-ui="noscript">${t('noscript')}</p></noscript>
  </section>
</main>
<aside class="compose" id="compose" aria-labelledby="msgH">
  <div class="compose-hd">
    <h2 id="msgH"><span data-ui="message">${t('message')}</span> <span class="count" id="count">0</span></h2>
    <span class="sent-note" id="sentNote" hidden>${svg('check')}<span data-ui="sent">${t('sent')}</span></span>
    <button type="button" class="icon-btn" id="composeClose" data-ui-label="done" aria-label="${t('done')}">${svg('down')}</button>
  </div>
  <p class="empty" id="empty" data-ui="empty">${t('empty')}</p>
  <div class="legend" id="legend" hidden><span class="lg-me" id="lgMe"></span><span class="lg-them" id="lgThem"></span></div>
  <ol class="msg" id="msg"></ol>
  <div class="send" id="send" hidden>
    <div class="send-main">
      <button type="button" class="btn btn-primary" id="shareBtn" hidden>${svg('send')}<span data-ui="send">${t('send')}</span></button>
      <button type="button" class="btn" id="copyBtn">${svg('copy')}<span data-ui="copy">${t('copy')}</span></button>
    </div>
    <div class="apps" id="apps">
      <a class="app app-wa" id="waBtn" href="#" target="_blank" rel="noopener noreferrer">${svg('whatsapp')}WhatsApp</a>
      <a class="app app-tg" id="tgBtn" href="#" target="_blank" rel="noopener noreferrer">${svg('telegram')}Telegram</a>
      <a class="app app-ln" id="lnBtn" href="#" target="_blank" rel="noopener noreferrer">${svg('line')}LINE</a>
      <a class="app" id="smsBtn" href="#">${svg('sms')}<span data-ui="sms">${t('sms')}</span></a>
      <a class="app" id="mailBtn" href="#">${svg('mail')}<span data-ui="email">${t('email')}</span></a>
    </div>
    <button type="button" class="linkbtn" id="clearBtn" data-ui="clear">${t('clear')}</button>
  </div>
  <p class="tip">${svg('photo')}<span data-ui="photoTip">${t('photoTip')}</span></p>
</aside>
</div>
<div class="bar" id="bar" hidden><button type="button" id="barBtn">${svg('chat')}<span data-ui="message">${t('message')}</span><span class="count" id="barCount">0</span>${svg('up')}</button></div>
<div class="scrim" id="scrim" hidden></div>
<footer class="foot">
  <p>${svg('shield')}<span data-ui="privacy">${t('privacy')}</span></p>
  <p><a href="#print" id="printLink" data-ui="print">${t('print')}</a> · <a href="${SITE}/downloads/" data-ui="download">${t('download')}</a> · <a href="${SITE}/talk/" data-ui="about">${t('about')}</a> · <a href="${REPO}">GitHub</a></p>
  <p>NoBorder Talk ${esc(pkg.version)} · <span data-ui="offline">${t('offline')}</span></p>
</footer>
<dialog class="dlg" id="fill" aria-labelledby="pvMe">
  <form method="dialog" id="fillForm" novalidate>
    <div class="dlg-body">
      <div class="pv">
        <p class="pv-me" id="pvMe"></p>
        <div id="pvThemWrap"><span class="pv-lab" data-ui="theySee">${t('theySee')}</span><p class="pv-them" id="pvThem"></p></div>
      </div>
      <p class="err" id="fillErr" role="alert" hidden></p>
      <div id="fillFields"></div>
    </div>
    <div class="dlg-foot">
      <button type="button" class="btn" id="fillCancel" data-ui="cancel">${t('cancel')}</button>
      <button class="btn btn-primary" value="ok" id="fillOk">${t('add')}</button>
    </div>
  </form>
</dialog>
<dialog class="dlg" id="hist" aria-labelledby="histH">
  <div class="dlg-in">
    <div class="dlg-hd"><h2 id="histH" data-ui="history">${t('history')}</h2><button type="button" class="icon-btn" id="histClose" data-ui-label="done" aria-label="${t('done')}">${svg('x')}</button></div>
    <div class="dlg-body"><div class="hist-list" id="histList"></div></div>
    <div class="dlg-foot"><button type="button" class="btn" id="histClear">${svg('trash')}<span data-ui="clear">${t('clear')}</span></button></div>
  </div>
</dialog>
<section id="printv" hidden></section>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script type="application/json" id="cfg">${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script>
</body>
</html>
`;
}
for (const c of codes) write(c === 'en' ? 'index.html' : `${c}/index.html`, page(c));

write('404.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found — NoBorder Talk</title><link rel="stylesheet" href="/app.css${v}"></head><body><header class="top"><a class="logo" href="/">${logo}<span>NoBorder Talk</span></a></header><main class="layout"><section class="intro"><h1>Page not found</h1><p><a href="/">Open NoBorder Talk</a></p></section></main></body></html>\n`);

// ---------- crawlers and headers ----------
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${codes.map((c) => `<url><loc>${ORIGIN}${pathOf(c)}</loc>${codes.map((a) => `<xhtml:link rel="alternate" hreflang="${a}" href="${ORIGIN}${pathOf(a)}"/>`).join('')}<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}/"/></url>`).join('\n')}
</urlset>
`);
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');
write('_headers', `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Content-Security-Policy: ${CSP}

/sw.js
  Cache-Control: no-cache

/app.js
  Cache-Control: public, max-age=31536000, immutable
/render.js
  Cache-Control: public, max-age=31536000, immutable
/icons.js
  Cache-Control: public, max-age=31536000, immutable
/app.css
  Cache-Control: public, max-age=31536000, immutable

/phrases.json
  Access-Control-Allow-Origin: *
  Cache-Control: public, max-age=3600
/lang/*
  Access-Control-Allow-Origin: *
  Cache-Control: public, max-age=3600
/downloads/*
  Access-Control-Allow-Origin: *
  Cache-Control: public, max-age=3600
`);

// ---------- downloads: the phrasebook in every language ----------
const CATS = ['zero', 'one', 'two', 'few', 'many', 'other'];
const book = {
  name: 'NoBorder Talk phrasebook',
  version: pkg.version,
  license: 'MIT',
  source: REPO,
  website: `${SITE}/talk/`,
  note: 'Sentences for small-business trade, one-to-one in every language. Placeholders like {qty} are filled with formatted values; see "types". Translations were drafted with AI help and checked for structure; corrections by native speakers are welcome.',
  languages: langs,
  types: data.types,
  categories: data.categories.map((id) => ({ id, name: Object.fromEntries(codes.map((c) => [c, (packs[c].cat || {})[id] || en.cat[id]])) })),
  enums: data.enums,
  words: Object.fromEntries(Object.keys(en.enum).map((k) => [k, Object.fromEntries(codes.map((c) => [c, (packs[c].enum || {})[k] ?? en.enum[k]]))])),
  phrases: data.phrases.map((p) => ({ n: p.n, id: p.id, category: p.cat, who: p.who, vars: p.vars, replies: p.replies, text: Object.fromEntries(codes.map((c) => [c, (packs[c].phrases || {})[p.id] || en.phrases[p.id]])) })),
  ui: Object.fromEntries(codes.map((c) => [c, { ...en.ui, ...(packs[c].ui || {}) }])),
};
const bookJSON = `${JSON.stringify(book, null, 1)}\n`;

const csvCell = (s) => { const x = s === undefined || s === null ? '' : String(s); return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
const csv = (rows) => `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
const phrasesCSV = csv([
  ['n', 'id', 'category', 'who', 'variables', ...codes],
  ...data.phrases.map((p) => [p.n, p.id, p.cat, { a: 'anyone', b: 'buyer', s: 'seller' }[p.who], Object.entries(p.vars).map(([k, t]) => `${k}:${t}`).join(' '), ...codes.map((c) => (packs[c].phrases || {})[p.id] || '')]),
]);
const wordRows = [];
for (const [k, val] of Object.entries(en.enum)) {
  if (typeof val === 'string') { wordRows.push([k, ...codes.map((c) => (packs[c].enum || {})[k] || '')]); continue; }
  for (const f of ['name', ...CATS]) {
    const row = [`${k}/${f}`, ...codes.map((c) => { const o = (packs[c].enum || {})[k]; return o && typeof o === 'object' ? o[f] || '' : ''; })];
    if (row.slice(1).some(Boolean)) wordRows.push(row);
  }
}
const wordsCSV = csv([['key', ...codes], ...wordRows]);
const appCSV = csv([
  ['key', ...codes],
  ...Object.keys(en.cat).map((k) => [`cat.${k}`, ...codes.map((c) => (packs[c].cat || {})[k] || '')]),
  ...Object.keys(en.ui).map((k) => [`ui.${k}`, ...codes.map((c) => (packs[c].ui || {})[k] || '')]),
]);
const readme = `NoBorder Talk phrasebook ${pkg.version}
${'='.repeat(26 + pkg.version.length)}

Ready-made sentences for small-business trade (questions about products,
quantity, price, samples, production, payment, shipping, documents and after
delivery), one-to-one in ${codes.length} languages. Each sentence has a stable number
(n) and an id, so the same sentence means the same thing in every language.

Files
  noborder-talk-phrasebook.json   everything in one file: languages, sentences
                                   with all translations, words, app texts
  noborder-talk-phrases.csv       sentences: one row per sentence, one column
                                   per language (UTF-8, opens in Excel/Sheets)
  noborder-talk-words.csv         units, colors, materials, trade terms,
                                   payment and shipping methods, documents
  noborder-talk-app.csv           topic names and app texts
  phrases.json                    sentence structure (variables, replies)
  lang/<code>.json                one language pack per language (texts)
  intl/<code>.json                locale data per language from Unicode CLDR:
                                   country, currency and month names, date
                                   order, digits, number and money patterns,
                                   units and durations (see intl/LICENSE)
  render.js                       the app's code that writes a sentence with
                                   its values (no dependencies)

Placeholders
  {qty} {unit} {money} {percent} {date} {duration} {weight} {size}
  {country} {currency} {color} {material} {incoterm} {pay} {ship} {doc} {text}
  are filled with values written for the reader's language. Unit words have
  one form per plural category (Unicode CLDR): name, zero, one, two, few,
  many, other. To write values like the app does, put intl/<code>.json into
  the language pack as "_intl" and use render.js:
    render('ko', { ...ko, _intl: intlKo }, en, phrase, { money: [12, 'USD'], unit: 'piece' })
  Without "_intl", render.js uses the Intl API of the browser, which does not
  have data for every language (Chrome has none for Khmer, Lao, Burmese and
  some others).

Quality
  The translations were drafted with AI help and checked for structure
  (placeholders, plural forms). They are used for real orders and payments,
  so corrections by native speakers are very welcome:
  ${REPO}

Licence
  MIT. Use it in your own apps and websites, free of charge, with the
  copyright notice in LICENSE. The files in intl/ are generated from Unicode
  CLDR data and are covered by the Unicode License v3 in intl/LICENSE.

App: ${ORIGIN}   Website: ${SITE}/talk/
`;
writeFileSync(join(out, 'downloads', 'noborder-talk-phrasebook.json'), bookJSON);
writeFileSync(join(out, 'downloads', 'noborder-talk-phrases.csv'), phrasesCSV);
writeFileSync(join(out, 'downloads', 'noborder-talk-words.csv'), wordsCSV);
writeFileSync(join(out, 'downloads', 'noborder-talk-app.csv'), appCSV);
const zipEntries = [
  ['noborder-talk-phrasebook/README.txt', readme],
  ['noborder-talk-phrasebook/LICENSE', read('LICENSE')],
  ['noborder-talk-phrasebook/noborder-talk-phrasebook.json', bookJSON],
  ['noborder-talk-phrasebook/noborder-talk-phrases.csv', phrasesCSV],
  ['noborder-talk-phrasebook/noborder-talk-words.csv', wordsCSV],
  ['noborder-talk-phrasebook/noborder-talk-app.csv', appCSV],
  ['noborder-talk-phrasebook/phrases.json', `${JSON.stringify(data, null, 2)}\n`],
  ...codes.map((c) => [`noborder-talk-phrasebook/lang/${c}.json`, `${JSON.stringify(packs[c], null, 2)}\n`]),
  ...codes.filter((c) => intlOf(c)).map((c) => [`noborder-talk-phrasebook/intl/${c}.json`, `${JSON.stringify(intlOf(c), null, 1)}\n`]),
  ['noborder-talk-phrasebook/intl/LICENSE', read('data/intl/LICENSE')],
  ['noborder-talk-phrasebook/render.js', read('src/render.js')],
];
writeFileSync(join(out, 'downloads', 'noborder-talk-phrasebook.zip'), zip(zipEntries));

// Minimal ZIP writer (deflate, UTF-8 names): enough for a download bundle.
function zip(entries) {
  const table = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const raw = Buffer.from(content, 'utf8');
    const comp = deflateRawSync(raw, { level: 9 });
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, comp);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12); central.writeUInt16LE(dosDate, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(comp.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const missing = ORDER.filter((c) => !available.has(c));
console.log(`NoBorder Talk ${pkg.version} (${BUILD}): ${codes.length} languages, ${data.phrases.length} sentences → dist/${missing.length ? `\n  not yet translated: ${missing.join(' ')}` : ''}`);
if (!existsSync(join(out, 'icon.svg'))) console.warn('  static/icon.svg is missing');
