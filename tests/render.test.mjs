// node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { render, renderParts, formatValue, encodeMessage, decodeMessage, cleanValues, isComplete, parseNum, validValue, _force } from '../src/render.js';

const data = JSON.parse(readFileSync(new URL('../data/phrases.json', import.meta.url), 'utf8'));
const lang = (c) => JSON.parse(readFileSync(new URL(`../data/lang/${c}.json`, import.meta.url), 'utf8'));
const intl = (c) => JSON.parse(readFileSync(new URL(`../data/intl/${c}.json`, import.meta.url), 'utf8'));
const en = lang('en');
const byId = Object.fromEntries(data.phrases.map((p) => [p.id, p]));
const codes = readdirSync(new URL('../data/lang/', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

test('phrase data is consistent', () => {
  const ns = new Set();
  const ids = new Set();
  for (const p of data.phrases) {
    assert.ok(Number.isInteger(p.n) && p.n > 0, `${p.id}: n`);
    assert.ok(!ns.has(p.n), `duplicate n ${p.n}`);
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`);
    ns.add(p.n); ids.add(p.id);
    assert.ok(data.categories.includes(p.cat), `${p.id}: category`);
    assert.ok(['a', 'b', 's'].includes(p.who), `${p.id}: who`);
    for (const t of Object.values(p.vars)) assert.ok(t in data.types, `${p.id}: type ${t}`);
    for (const r of p.replies) assert.ok(byId[r], `${p.id}: reply ${r} does not exist`);
    assert.equal(typeof en.phrases[p.id], 'string', `${p.id}: English text`);
    const inText = [...en.phrases[p.id].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(inText, Object.keys(p.vars).sort(), `${p.id}: placeholders match vars`);
  }
  for (const [type, list] of Object.entries(data.enums)) {
    for (const k of list) assert.ok(en.enum[`${type}.${k}`] !== undefined, `English word for ${type}.${k}`);
  }
});

test('renders sentences with formatted values', () => {
  assert.equal(render('en', en, en, byId['qty.want'], { qty: [20, 'piece'] }), 'I would like to order 20 pieces.');
  assert.equal(render('en', en, en, byId['qty.want'], { qty: [1, 'piece'] }), 'I would like to order 1 piece.');
  assert.equal(render('en', en, en, byId['price.unit_is'], { money: [12.5, 'USD'], unit: 'piece' }), 'The price is US$12.50 per piece.');
  assert.equal(render('en', en, en, byId['pay.deposit'], { percent: 30, money: [75, 'USD'] }), 'Please pay a 30% deposit (US$75.00) to start production.');
  assert.equal(render('en', en, en, byId['custom.color_want'], { color: 'navy' }), 'We would like it in navy blue.');
  assert.equal(render('en', en, en, byId['qty.can_by'], { qty: [1500, 'piece'], date: '2027-01-20' }), 'Can you make 1,500 pieces by January 20, 2027?');
  assert.equal(render('en', en, en, byId['custom.size_want'], { size: [200, 150, null, 'centimeter'] }), 'We would like the size 200 × 150 cm.');
  assert.equal(render('en', en, en, byId['prod.takes'], { duration: [3, 'week'] }), 'Production takes 3 weeks.');
  assert.equal(render('en', en, en, byId['ship.to'], { country: 'KR' }), 'Please ship to South Korea.');
  assert.equal(render('en', en, en, byId['qty.want'], {}), 'I would like to order ….');
});

test('formats values for other languages with Intl', () => {
  assert.equal(formatValue('de', {}, en, 'money', [1234.5, 'EUR']).replace(/\s/g, ' '), '1.234,50 €');
  assert.equal(formatValue('ko', {}, en, 'money', [12000, 'KRW']), '₩12,000');
  assert.match(formatValue('km', {}, en, 'country', 'KR'), /កូរ៉េ/);
  assert.equal(formatValue('en', {}, en, 'weight', [12, 'kilogram']), '12 kg');
  const ru = { enum: { 'unit.piece': { name: 'штука', one: '{n} штука', few: '{n} штуки', many: '{n} штук', other: '{n} штуки' } } };
  assert.equal(formatValue('ru', ru, en, 'qty', [1, 'piece']), '1 штука');
  assert.equal(formatValue('ru', ru, en, 'qty', [3, 'piece']), '3 штуки');
  assert.equal(formatValue('ru', ru, en, 'qty', [20, 'piece']), '20 штук');
});

test('every language renders every sentence without leftover placeholders', () => {
  const sample = { qty: [20, 'piece'], unit: 'piece', money: [12, 'USD'], percent: 30, date: '2027-01-20', duration: [3, 'week'], weight: [12, 'kilogram'], size: [200, 150, null, 'centimeter'], country: 'KH', currency: 'USD', color: 'blue', material: 'cotton', incoterm: 'FOB', pay: 'bank', ship: 'sea', doc: 'invoice', text: 'AB123' };
  for (const c of codes) {
    const pack = lang(c);
    for (const p of data.phrases) {
      const values = Object.fromEntries(Object.entries(p.vars).map(([name, type]) => [name, sample[type]]));
      const parts = renderParts(c, pack, en, p, values);
      const s = parts.map((x) => x.s).join('');
      assert.ok(!/\{\w+\}/.test(s) && !parts.some((x) => x.empty), `${c} ${p.id}: ${s}`);
    }
  }
});

test('parses numbers typed with any digits and separators', () => {
  assert.equal(parseNum('1,500', 'en', true), 1500);
  assert.equal(parseNum('1.500', 'en', true), 1500);
  assert.ok(Number.isNaN(parseNum('1.5', 'en', true)));
  assert.equal(parseNum('12.5', 'en'), 12.5);
  assert.equal(parseNum('12,5', 'de'), 12.5);
  assert.equal(parseNum('1.500', 'de'), 1500);
  assert.equal(parseNum('១២', 'km', true), 12);
  assert.equal(parseNum('٣٫٥', 'ar'), 3.5);
  assert.equal(parseNum('๒๐', 'th', true), 20);
  assert.equal(parseNum('1 500', 'fr', true), 1500);
  assert.ok(Number.isNaN(parseNum('12a', 'en')));
  assert.ok(Number.isNaN(parseNum('', 'en')));
});

test('messages round-trip through the link and bad values are dropped', () => {
  const msg = { from: 'km', to: 'ko', items: [{ n: 48, v: { qty: [20, 'piece'] } }, { n: 1, v: {} }] };
  const code = encodeMessage(msg);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const back = decodeMessage(code);
  assert.deepEqual(back, { from: 'km', to: 'ko', items: [{ n: 48, v: { qty: [20, 'piece'] } }, { n: 1, v: {} }] });
  assert.throws(() => decodeMessage('not-json'));
  const evil = decodeMessage(Buffer.from(JSON.stringify({ v: 1, f: '<script>', t: 'ko', m: [[62, { money: ['1e9', 'US$$'], unit: 'piece' }]] })).toString('base64url'));
  assert.equal(evil.from, 'en');
  assert.deepEqual(cleanValues(byId['price.unit_is'], evil.items[0].v, data.enums), { unit: 'piece' });
  assert.equal(isComplete(byId['price.unit_is'], { money: [12, 'USD'], unit: 'piece' }, data.enums), true);
  assert.equal(validValue('text', 'x'.repeat(201), data.enums), false);
  assert.equal(validValue('color', 'gold', data.enums), false);
  assert.equal(validValue('date', '2027-02-30', data.enums), false);
});

test('shipped CLDR data writes values where browsers have none (Chrome and Khmer)', () => {
  const km = { ...lang('km'), _intl: intl('km') };
  const my = { ...lang('my'), _intl: intl('my') };
  _force.shipped = true;
  try {
    assert.equal(formatValue('km', km, en, 'date', '2027-01-20'), '20 មករា 2027');
    assert.equal(formatValue('km', km, en, 'duration', [3, 'week']), '3 សប្ដាហ៍');
    assert.equal(formatValue('km', km, en, 'money', [1234.5, 'USD']), '1,234.50$');
    assert.match(formatValue('km', km, en, 'country', 'KR'), /^កូរ៉េ/);
    assert.equal(formatValue('my', my, en, 'money', [12, 'USD']).replace(/\s/g, ' '), '၁၂.၀၀ US$');
    assert.equal(formatValue('my', my, en, 'date', '2027-01-20'), '၂၀၂၇ ဇန်နဝါရီ ၂၀');
    assert.equal(formatValue('my', my, en, 'qty', [20, 'piece']).includes('၂၀'), true);
  } finally { _force.shipped = false; }
});

test('a value that ends with a period does not double the sentence period', () => {
  const ru = { ...lang('ru'), _intl: intl('ru') };
  for (const p of data.phrases.filter((x) => Object.values(x.vars).includes('date'))) {
    const v = Object.fromEntries(Object.entries(p.vars).map(([n, t]) => [n, t === 'date' ? '2027-01-20' : t === 'qty' ? [5, 'piece'] : undefined]));
    assert.ok(!render('ru', ru, en, p, v).includes('г..'), p.id);
  }
});

test('money keeps the typed decimals and fixed currency digits in every browser', () => {
  assert.equal(formatValue('de', {}, en, 'money', [0.125, 'EUR']).replace(/\s/g, ' '), '0,125 €');
  assert.equal(formatValue('en', {}, en, 'money', [12, 'USD']), 'US$12.00');
  assert.equal(formatValue('en', {}, en, 'money', [0.145, 'USD']), 'US$0.145');
  assert.equal(formatValue('en', {}, en, 'money', [2500, 'IDR']).replace(/\s/g, ' '), 'IDR 2,500');
  _force.shipped = true;
  try {
    const km = { ...lang('km'), _intl: intl('km') };
    assert.equal(formatValue('km', km, en, 'money', [0.145, 'USD']), '0.145$');
    assert.equal(formatValue('km', km, en, 'money', [12, 'JPY']), '12 JP¥');
    const ne = { ...lang('ne'), _intl: intl('ne') };
    assert.equal(formatValue('ne', ne, en, 'qty', [1500000, 'piece']).includes('१५,००,०००'), true);
  } finally { _force.shipped = false; }
});

test('links with impossible values are cleaned', () => {
  assert.equal(validValue('date', '2027-02-31', data.enums), false);
  assert.equal(validValue('date', '2028-02-29', data.enums), true);
  assert.equal(validValue('qty', [1.5, 'piece'], data.enums), false);
  assert.equal(validValue('qty', [0, 'piece'], data.enums), false);
  assert.equal(validValue('qty', [1.5, 'kilogram'], data.enums), true);
  assert.equal(validValue('country', 'EU', data.enums), false);
  assert.equal(validValue('currency', 'ABC', data.enums), false);
  assert.equal(validValue('percent', 150, data.enums), false);
});

test('full-width digits and separators are read', () => {
  assert.equal(parseNum('１．５', 'ja'), 1.5);
  assert.equal(parseNum('１，５００', 'ja', true), 1500);
});

test('weights and durations follow plural rules', () => {
  const pl = { ...lang('pl'), _intl: intl('pl') };
  assert.equal(formatValue('pl', pl, en, 'weight', [1, 'pound']), '1 funt');
  assert.equal(formatValue('pl', pl, en, 'weight', [2, 'pound']), '2 funty');
  assert.equal(formatValue('pl', pl, en, 'weight', [5, 'pound']), '5 funtów');
  const fil = { ...lang('fil'), _intl: intl('fil') };
  assert.equal(formatValue('fil', fil, en, 'duration', [4, 'day']), '4 na araw');
  assert.equal(formatValue('fil', fil, en, 'duration', [1, 'day']), '1 araw');
});

test('typed text can be isolated for right-to-left readers', () => {
  const s = render('en', en, en, byId['ship.tracking'], { text: 'AB 123' }, { isolate: true });
  assert.ok(s.includes('⁨AB 123⁩'));
});
