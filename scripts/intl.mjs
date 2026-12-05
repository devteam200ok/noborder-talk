#!/usr/bin/env node
// Writes data/intl/<code>.json: the locale data the app needs to write values
// in each language — country, currency and language names, month names and
// date order, digits, number and money patterns, units and durations. It is
// taken from Unicode CLDR through the ICU data in Node.js (official builds
// include all locales).
//
// Why ship it: browsers do not all carry this data. Chrome, for example, has
// none for Khmer, Lao, Burmese, Nepali, Sinhala, Mongolian, Georgian, Hausa,
// Yoruba and Zulu, and would write "South Korea" and "January 20, 2027" in
// the middle of a Khmer sentence.
//
// Run it again after adding a language or upgrading Node:  node scripts/intl.mjs
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COUNTRIES, CURRENCIES, UNITS_DURATION, LANGUAGES } from '../src/render.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'data', 'intl');
mkdirSync(outDir, { recursive: true });
const extra = readdirSync(join(root, 'data', 'lang')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((c) => !LANGUAGES.includes(c));
const codes = [...LANGUAGES, ...extra];

const checkIcu = new Intl.DisplayNames(['km'], { type: 'region' }).of('KR');
if (checkIcu === 'South Korea' || checkIcu === 'KR') {
  console.error('This Node.js has no full ICU data (small-icu). Use an official Node.js build.');
  process.exit(1);
}

// Known mistakes in the CLDR data, corrected here (and worth reporting upstream).
const FIX = {
  // Yoruba has the names of South and North Korea swapped ("Ariwa" = north,
  // "Guusu" = south), and shortens day and week to "ọj" and "ọṣ".
  yo: {
    region: { KR: 'Guusu Kọria', KP: 'Ariwa Kọria' },
    dur: { day: { other: 'ọjọ́ {n}' }, week: { other: 'ọ̀sẹ̀ {n}' }, month: { other: 'oṣù {n}' } },
  },
};

function samples(lang) {
  // One number for every plural category the language uses (Filipino needs 4, 6 or 9 for "other").
  const pr = new Intl.PluralRules(lang);
  const out = {};
  for (let n = 0; n <= 300; n++) { const c = pr.select(n); if (!(c in out)) out[c] = n; }
  for (const n of [1000000, 0.5, 1.5, 2.5, 0.1, 1.1, 2.1]) { const c = pr.select(n); if (!(c in out)) out[c] = n; }
  return out;
}

for (const c of codes) {
  const greg = `${c}-u-ca-gregory`;
  const n = c === 'en' ? 'en-001' : c; // international English for money: "US$12.00"
  const nf = new Intl.NumberFormat(n, { useGrouping: false });
  const digits = [...Array(10).keys()].map((d) => nf.format(d)).join('');
  const parts = new Intl.NumberFormat(n).formatToParts(1234567.5);
  const ints = parts.filter((p) => p.type === 'integer').map((p) => p.value.length);
  const sep = {
    d: (parts.find((p) => p.type === 'decimal') || {}).value || '.',
    g: (parts.find((p) => p.type === 'group') || {}).value || ',',
    // group sizes ("12,34,567" in Hindi: 3 then 2) and whether 1234 is grouped at all
    g1: ints.length > 1 ? ints[ints.length - 1] : 3,
    g2: ints.length > 2 ? ints[ints.length - 2] : (ints.length > 1 ? ints[ints.length - 1] : 3),
    min: new Intl.NumberFormat(n).formatToParts(1234).some((p) => p.type === 'group') ? 1 : 2,
  };
  const nu = new Intl.NumberFormat(n).resolvedOptions().numberingSystem;

  // Money: one pattern ("{n} {c}") and each currency's symbol in this language.
  const mp = new Intl.NumberFormat(n, { style: 'currency', currency: 'USD' }).formatToParts(1234.5);
  let pattern = '';
  let inNumber = false;
  for (const p of mp) {
    if (['integer', 'group', 'decimal', 'fraction'].includes(p.type)) { if (!inNumber) { pattern += '{n}'; inNumber = true; } continue; }
    inNumber = false;
    pattern += p.type === 'currency' ? '{c}' : p.value;
  }
  const symbols = Object.fromEntries(CURRENCIES.map((cur) => [cur, (new Intl.NumberFormat(n, { style: 'currency', currency: cur }).formatToParts(1).find((p) => p.type === 'currency') || {}).value || cur]));

  // Dates: "{d} {M} {y}" plus the month names as they appear in a long date.
  const dtf = new Intl.DateTimeFormat(greg, { dateStyle: 'long', timeZone: 'UTC' });
  const datePattern = dtf.formatToParts(Date.UTC(2027, 0, 20)).map((p) => ({ day: '{d}', month: '{M}', year: '{y}' }[p.type] || p.value)).join('');
  const months = [...Array(12).keys()].map((m) => dtf.formatToParts(Date.UTC(2027, m, 20)).find((p) => p.type === 'month').value);

  // Durations: one form per plural category, with {n} where the number goes.
  const dur = {};
  for (const u of UNITS_DURATION) {
    const f = new Intl.NumberFormat(c, { style: 'unit', unit: u, unitDisplay: 'long', maximumFractionDigits: 1 });
    const fn = new Intl.NumberFormat(c, { maximumFractionDigits: 1 });
    dur[u] = Object.fromEntries(Object.entries(samples(c)).map(([cat, n]) => [cat, f.format(n).replace(fn.format(n), '{n}')]));
  }
  // Weights: one short form per plural category too ("1 funt", "2 funty", "5 funtów").
  const unitForms = (u) => {
    const f = new Intl.NumberFormat(c, { style: 'unit', unit: u, unitDisplay: 'short', maximumFractionDigits: 3 });
    const fn = new Intl.NumberFormat(c, { maximumFractionDigits: 3 });
    return Object.fromEntries(Object.entries(samples(c)).map(([cat, k]) => [cat, f.format(k).replace(fn.format(k), '{n}')]));
  };
  const symbol = (u) => (new Intl.NumberFormat(c, { style: 'unit', unit: u, unitDisplay: 'short' }).formatToParts(1).filter((p) => p.type === 'unit').map((p) => p.value).join('').trim()) || u;

  const region = new Intl.DisplayNames([c], { type: 'region' });
  const currency = new Intl.DisplayNames([c], { type: 'currency' });
  const language = new Intl.DisplayNames([c], { type: 'language' });
  const data = {
    digits,
    nu,
    num: sep,
    money: { p: pattern, s: symbols },
    date: { p: datePattern, m: months },
    dur,
    unit: { kilogram: unitForms('kilogram'), gram: unitForms('gram'), pound: unitForms('pound') },
    sym: { centimeter: symbol('centimeter'), meter: symbol('meter'), inch: symbol('inch') },
    region: Object.fromEntries(COUNTRIES.map((k) => [k, region.of(k) || k])),
    currency: Object.fromEntries(CURRENCIES.map((k) => [k, currency.of(k) || k])),
    lang: Object.fromEntries(codes.map((k) => [k, language.of(k) || k])),
  };
  for (const [section, values] of Object.entries(FIX[c] || {})) Object.assign(data[section], values);
  writeFileSync(join(outDir, `${c}.json`), `${JSON.stringify(data, null, 1)}\n`);
}
console.log(`data/intl: ${codes.length} languages (Node ${process.versions.node}, ICU ${process.versions.icu}, CLDR ${process.versions.cldr})`);
