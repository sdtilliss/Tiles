# Tiles

The classic crossword tile game in the browser — standard 15×15 board, the standard 100-tile English set, the NASPA Word List 2023 (196,601 words), and a computer opponent with a 0–100 strength slider.

## Run it

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # engine tests, incl. brute-force move-gen checks and AI self-play
npm run build      # production build
```

## Deploy

It's a standard Next.js app with no environment variables or backend: import the repo on Vercel (or run `vercel`) and it deploys as-is.

## Play offline

After one visit online, the game works with no connection: every difficulty level, and saved games too. Add it to your home screen for an app icon that opens full-screen:

- **iPhone (Chrome or Safari, iOS 16.4+):** tap Share (in Chrome it's in the address bar) → **Add to Home Screen**. Open it once from the home screen while online, because home-screen apps keep their own storage.
- **Android / desktop Chrome:** menu → **Install app** (or **Add to Home screen**).

The service worker is generated at build time (`scripts/build-service-worker.mjs` writes `public/sw.js` with the build's hashed files), so `npm run build` is required, not just `next build`. The page is network-first, so online visits always get the latest deploy; the cached copy is the fallback.

## How it works

Everything runs client-side. The dictionary and AI live in a Web Worker so the UI never blocks.

| Path | What it does |
| --- | --- |
| `src/engine/constants.ts` | Board layout, premium squares, tile counts and values |
| `src/engine/rules.ts` | Validates a placement (single line, no gaps, connected, covers ★ first) and scores every word formed |
| `src/engine/lexicon.ts` | Compact trie (~430k nodes, ~4 MB) built from `public/dictionary.txt` in ~80 ms |
| `src/engine/movegen.ts` | Appel–Jacobson move generator: finds every legal play, typically in 10–50 ms |
| `src/engine/leave.ts` | Heuristic value of the tiles kept after a move |
| `src/engine/equity.ts` | Static equity: points now + leave value (or the rack swing once the bag is empty) |
| `src/engine/simulate.ts` | Monte Carlo look-ahead: deals the opponent random racks and plays out their best reply |
| `src/engine/endgame.ts` | Endgame search (negamax, alpha-beta, iterative deepening) for when the bag is empty |
| `src/engine/ai.ts` | Picks a move for a difficulty level (see below) |
| `src/engine/game.ts` | Game state transitions: play, swap, pass, end-of-game scoring |
| `src/worker/` | Worker that owns the dictionary + AI, and a promise-based client |
| `src/components/` | React UI: board, rack, drag and drop, keyboard entry, sidebar, dialogs |

### Difficulty

The level is saved with each game and stays fixed once the game is underway. You can change it in the sidebar until the first move, or pick one when you start a new game (from the New game dialog or the game-over screen).

- **100 (Max)**: thinks for up to ~2.5 s. It shortlists its 10 highest-equity moves (points + value of the tiles it keeps), then simulates. Each round deals you a random rack from the unseen tiles and finds your best reply to every candidate, and it plays the move with the best average margin. Once the bag is empty it switches to an endgame search over both known racks, which usually solves to the end of the game. It still swaps a hopeless rack. Over 72 games against the previous static version (each deal played twice, seats swapped), it won 55% with an average spread of +18.
- **Below 100**: ranks every legal move by equity and aims at a point between its worst and best options, with noise that narrows as the level rises. How much it cares about its leave also scales with the level.

In self-play, average points per move are roughly 6 at level 0, 18 at 50, and 35 at 100.

### Timed games

Pick a clock in the New game dialog (or on the game-over screen). It's saved with the game.

- **Untimed** (the default): no clocks.
- **Blitz**: 5 minutes each. A player whose clock runs out loses, whatever the score.
- **Tournament**: 25 minutes each. A clock can run past zero; at the end, each player loses 10 points per minute (or part of one) they went over.

The computer has a clock too, and caps its thinking time at a tenth of what it has left. Clocks pause while the page is hidden (another tab, the app in the background, the phone locked), and the time used so far is saved then, so a reload doesn't refund it.

### Dictionary

`public/dictionary.txt` is one uppercase word per line. To swap in a different list (e.g. Collins, or the public-domain ENABLE list):

```bash
npm run dictionary -- path/to/wordlist.txt
```

Lines may carry definitions after the word; only the first token is kept.

## Rules implemented

- First word covers the center star; later words must connect.
- Premiums apply only to newly placed tiles; 50-point bingo for using all 7.
- Swapping requires at least 7 tiles in the bag.
- The game ends when a player goes out with the bag empty (they gain the opponent's rack value, the opponent loses it) or after six consecutive scoreless turns (each player loses their own rack value).
- Invalid words are rejected with no penalty (no challenge rule).
- Timed games: Blitz loses on time; Tournament charges 10 points per minute over (see above).
