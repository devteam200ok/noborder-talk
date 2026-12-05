# Contributing

Thank you for helping. The most valuable help is from native speakers who read the sentences in their language and fix anything that is unclear, impolite or not exactly what the English says.

## Correct a translation

1. Open `data/lang/<code>.json` (for example `km.json` for Khmer).
2. Fix the text. Keep every `{placeholder}` exactly as it is; you can move it where your grammar needs it.
3. Run `node scripts/check.mjs <code>` and fix anything it reports.
4. Open a pull request, or open an issue with the sentence id and your correction if you prefer not to use git.

Rules for every sentence:

- **Same meaning, nothing added or dropped.** These sentences are used for real orders and payments. Keep "per {unit}", "or more", "about", "deposit" versus "balance" versus "full amount", and "including/not including shipping" exactly as precise as the English.
- The values put into placeholders cannot change their form (no case endings or articles). If your grammar needs that, rephrase, for example "Price per piece: …".
- Polite, clear business language. Short sentences.
- Keep PayPal, Wise, DHL, FedEx and the trade codes EXW, FOB, CIF, DAP, DDP as they are.

Unit words (`enum` → `unit.*`) have a `name` (used after "per") and one form for each plural category your language uses (Unicode CLDR: `zero`, `one`, `two`, `few`, `many`, `other`), each with `{n}` where the number goes. `check.mjs` tells you which categories are needed.

## Add a sentence

1. Add it to `data/phrases.json` with the **next unused number** `n` and a new `id` (`topic.short_name`). Never change or reuse the number or id of an existing sentence: messages already sent refer to them.
2. Add the English text to `data/lang/en.json` → `phrases`.
3. Other languages show the English text until they are translated. Translations in the same pull request are welcome.
4. Run `node scripts/check.mjs` (it lists the languages that still need the new sentence; that is fine) and `npm test`.

Good sentences are about a fact both sides need to agree on, can be answered with a photo or another sentence, and work with plain values. Things that need free text (names, addresses, bank details) are better sent as a photo or with the `{text}` placeholder, which is shown exactly as typed.

## Add a language

Copy `data/lang/en.json` to `data/lang/<code>.json`, fill in `_meta` (`name` in English, `native` name, `dir` `ltr` or `rtl`), translate, and run `node scripts/check.mjs <code>`. Add the code to `LANGUAGES` in `src/render.js`, then run `node scripts/intl.mjs` to generate the language's locale data in `data/intl/` (an official Node.js build has the data for every language).

## Code

The app is plain JavaScript modules with no build step other than `scripts/build.mjs` and no dependencies. Keep it small and fast on cheap phones and slow connections. Run `npm test` before a pull request.
