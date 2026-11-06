const TERMINAL = 1 << 26;
const LETTER_BITS = TERMINAL - 1;

/**
 * A compact, immutable trie over A–Z.
 *
 * Each node is two ints: a mask (bits 0–25 = which letters have children,
 * bit 26 = a word ends here) and the index of its first child. Children are
 * stored contiguously in letter order, so the child for letter L is
 * `base + popcount(mask & ((1 << L) - 1))`. ~200k words fit in ~4 MB.
 */
export class Lexicon {
  readonly root = 0;

  private constructor(
    private readonly masks: Int32Array,
    private readonly bases: Int32Array,
  ) {}

  static fromText(text: string): Lexicon {
    const builder = new TrieBuilder();
    for (const line of text.split('\n')) {
      const word = line.trim().toUpperCase();
      if (/^[A-Z]{2,15}$/.test(word)) builder.insert(word);
    }
    return builder.compile((masks, bases) => new Lexicon(masks, bases));
  }

  static fromWords(words: Iterable<string>): Lexicon {
    return Lexicon.fromText([...words].join('\n'));
  }

  get nodeCount(): number {
    return this.masks.length;
  }

  /** Child node for a letter index (0–25), or -1. */
  child(node: number, letter: number): number {
    const mask = this.masks[node];
    if (((mask >> letter) & 1) === 0) return -1;
    return this.bases[node] + popcount(mask & ((1 << letter) - 1));
  }

  /** Bitmask of letters that have children. */
  childMask(node: number): number {
    return this.masks[node] & LETTER_BITS;
  }

  /** Index of the first child; the rest follow in letter order. */
  firstChild(node: number): number {
    return this.bases[node];
  }

  isTerminal(node: number): boolean {
    return (this.masks[node] & TERMINAL) !== 0;
  }

  has(word: string): boolean {
    let node = this.root;
    for (let i = 0; i < word.length; i++) {
      const letter = word.charCodeAt(i) - 65;
      if (letter < 0 || letter > 25) return false;
      node = this.child(node, letter);
      if (node < 0) return false;
    }
    return this.isTerminal(node);
  }
}

function popcount(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** Builds a first-child/next-sibling trie, then flattens it breadth-first. */
class TrieBuilder {
  private letter = new Uint8Array(1 << 16);
  private firstChild = new Int32Array(1 << 16).fill(-1);
  private nextSibling = new Int32Array(1 << 16).fill(-1);
  private terminal = new Uint8Array(1 << 16);
  private count = 1;

  insert(word: string): void {
    let node = 0;
    for (let i = 0; i < word.length; i++) {
      const letter = word.charCodeAt(i) - 65;
      let prev = -1;
      let child = this.firstChild[node];
      while (child !== -1 && this.letter[child] !== letter) {
        prev = child;
        child = this.nextSibling[child];
      }
      if (child === -1) {
        child = this.allocate(letter);
        if (prev === -1) this.firstChild[node] = child;
        else this.nextSibling[prev] = child;
      }
      node = child;
    }
    this.terminal[node] = 1;
  }

  compile<T>(create: (masks: Int32Array, bases: Int32Array) => T): T {
    const n = this.count;
    const masks = new Int32Array(n);
    const bases = new Int32Array(n);
    const order = new Int32Array(n); // new index -> builder index
    const kids: number[] = [];
    let tail = 1;
    for (let head = 0; head < tail; head++) {
      const old = order[head];
      kids.length = 0;
      for (let c = this.firstChild[old]; c !== -1; c = this.nextSibling[c]) kids.push(c);
      kids.sort((a, b) => this.letter[a] - this.letter[b]);
      let mask = this.terminal[old] ? TERMINAL : 0;
      bases[head] = tail;
      for (const kid of kids) {
        mask |= 1 << this.letter[kid];
        order[tail++] = kid;
      }
      masks[head] = mask;
    }
    return create(masks, bases);
  }

  private allocate(letter: number): number {
    if (this.count === this.letter.length) this.grow();
    const id = this.count++;
    this.letter[id] = letter;
    return id;
  }

  private grow(): void {
    const size = this.letter.length * 2;
    const extend = <A extends Uint8Array | Int32Array>(src: A, make: (n: number) => A, fill?: number): A => {
      const next = make(size);
      if (fill !== undefined) next.fill(fill);
      next.set(src);
      return next;
    };
    this.letter = extend(this.letter, (n) => new Uint8Array(n));
    this.terminal = extend(this.terminal, (n) => new Uint8Array(n));
    this.firstChild = extend(this.firstChild, (n) => new Int32Array(n), -1);
    this.nextSibling = extend(this.nextSibling, (n) => new Int32Array(n), -1);
  }
}
