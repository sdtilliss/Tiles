/**
 * Heuristic value (in points) of the tiles kept on the rack after a move.
 * Rough approximation of published single-tile leave values, plus penalties
 * for duplicates and vowel/consonant imbalance. Good leaves (blanks, S, ERS…)
 * are worth sacrificing a few points for; clunky ones (UUV, IIO…) are not.
 */
const TILE_LEAVE: Record<string, number> = {
  '?': 24, A: 0.5, B: -2, C: 0.5, D: 0.5, E: 2.5, F: -1.5, G: -2, H: 0.5, I: -1, J: -2.5, K: -1, L: -0.5,
  M: 0.5, N: 0.5, O: -1.5, P: -0.5, Q: -6, R: 1.5, S: 7.5, T: 0, U: -3, V: -4.5, W: -3, X: 3, Y: -0.5, Z: 2,
};

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

export function evaluateLeave(leave: string): number {
  if (leave.length === 0) return 0;

  const counts = new Map<string, number>();
  let value = 0;
  let vowels = 0;
  let consonants = 0;
  for (const ch of leave) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
    value += TILE_LEAVE[ch] ?? 0;
    if (ch === '?') continue;
    if (VOWELS.has(ch)) vowels++;
    else consonants++;
  }

  for (const [ch, n] of counts) {
    if (n < 2 || ch === '?') continue;
    const penalty = ch === 'S' ? 1.5 : VOWELS.has(ch) ? 3.5 : 2.5;
    value -= (penalty * (n - 1) * n) / 2;
  }

  const letters = vowels + consonants;
  if (letters > 0) {
    const imbalance = Math.abs(vowels - letters * 0.42);
    value -= Math.max(0, imbalance - 0.5) * 2.5;
    if (vowels === 0 && consonants >= 3) value -= 2 * (consonants - 2);
    if (consonants === 0 && vowels >= 3) value -= 2 * (vowels - 2);
  }

  if (counts.has('Q')) value += counts.has('U') ? 3 : counts.has('?') ? 0 : -3;
  return value;
}
