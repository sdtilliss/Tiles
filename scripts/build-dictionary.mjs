// Normalizes a raw word list into public/dictionary.txt.
//
// Usage: node scripts/build-dictionary.mjs <path-to-word-list>
//
// Accepts one entry per line; only the first whitespace-separated token is kept,
// so lists that carry definitions (e.g. "QI the vital force ... [n QIS]") work too.
// Output is uppercase, A–Z only, 2–15 letters, de-duplicated and sorted.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/build-dictionary.mjs <path-to-word-list>');
  process.exit(1);
}

const words = new Set();
for (const line of readFileSync(input, 'utf8').split(/\r?\n/)) {
  const word = line.trim().split(/\s+/)[0]?.toUpperCase();
  if (word && /^[A-Z]{2,15}$/.test(word)) words.add(word);
}

const sorted = [...words].sort();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dictionary.txt');
writeFileSync(out, sorted.join('\n') + '\n');
console.log(`Wrote ${sorted.length.toLocaleString()} words to ${out}`);
