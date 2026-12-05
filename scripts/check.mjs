#!/usr/bin/env node
// Checks every language file in data/lang against en.json: same phrase,
// topic, enum and UI keys, the same {placeholders}, and unit forms for every
// plural category the language uses (Intl.PluralRules), each with {n}.
//   node scripts/check.mjs          all languages
//   node scripts/check.mjs km th    only these
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'lang');
const en = JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8'));
const ph = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
// --strict: a missing translation is an error (releases). Without it, a missing
// translation is a warning, so a new English sentence alone still passes.
const strict = process.argv.includes('--strict');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let bad = 0;
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'en.json' && (!only.length || only.includes(f.slice(0, -5))));
for (const f of files) {
  const code = f.slice(0, -5);
  const problems = [];
  const todo = []; // missing translations: warnings unless --strict
  let d;
  try { d = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) { console.log(`✗ ${f}: invalid JSON (${e.message})`); bad++; continue; }
  const m = d._meta || {};
  for (const k of ['name', 'native', 'dir']) if (!m[k]) problems.push(`_meta.${k} missing`);
  let cats;
  try { cats = new Intl.PluralRules(code).resolvedOptions().pluralCategories; } catch { cats = ['other']; }
  for (const sec of ['cat', 'phrases', 'ui']) {
    const src = en[sec];
    const got = d[sec] || {};
    const missing = Object.keys(src).filter((k) => typeof got[k] !== 'string' || !got[k].trim());
    if (missing.length) todo.push(`${sec}: ${missing.length} not translated yet (${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ' …' : ''})`);
    const extra = Object.keys(got).filter((k) => !(k in src));
    if (extra.length) problems.push(`${sec}: unknown keys ${extra.slice(0, 5).join(', ')}`);
    for (const k of Object.keys(src)) if (typeof got[k] === 'string' && ph(got[k]) !== ph(src[k])) problems.push(`${sec}.${k}: placeholders {${ph(got[k])}} ≠ {${ph(src[k])}}`);
  }
  const E = d.enum || {};
  for (const [k, v] of Object.entries(en.enum)) {
    const g = E[k];
    if (typeof v === 'string') { if (typeof g !== 'string' || !g.trim()) todo.push(`enum.${k} not translated yet`); continue; }
    if (!g || typeof g !== 'object') { todo.push(`enum.${k} not translated yet (needs name + ${cats.join('/')})`); continue; }
    if (!g.name) problems.push(`enum.${k}.name missing`);
    for (const c of cats) {
      if (typeof g[c] !== 'string' || !g[c].includes('{n}')) problems.push(`enum.${k}.${c} missing or without {n}`);
    }
  }
  if (strict) problems.push(...todo);
  if (problems.length) { bad++; console.log(`✗ ${f}\n  - ${problems.slice(0, 12).join('\n  - ')}`); }
  else if (todo.length) console.log(`! ${f} (${m.native}): English is shown for now\n  - ${todo.slice(0, 6).join('\n  - ')}`);
  else console.log(`✓ ${f} (${m.native})`);
}
const total = Object.keys(en.phrases).length;
console.log(`\n${files.length - bad}/${files.length} languages OK (${total} phrases, ${Object.keys(en.enum).length} enum items, ${Object.keys(en.ui).length} UI texts).`);
process.exit(bad ? 1 : 0);
