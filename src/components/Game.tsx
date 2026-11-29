'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { shuffle } from '@/engine/bag';
import { cellIndex, colOf, createBoard, inBounds, rowOf } from '@/engine/board';
import { BLANK, DEFAULT_DIFFICULTY } from '@/engine/constants';
import {
  applyAiDecision,
  applyExchange,
  applyPass,
  applyPlay,
  canChangeDifficulty,
  canExchange,
  newGame,
  unseenTiles,
  winner,
  withDifficulty,
} from '@/engine/game';
import { analyzePlacement } from '@/engine/rules';
import type { Board as BoardCells, Direction, GameState, MoveRecord, PlayAnalysis, Placement, Tile } from '@/engine/types';
import { useEngine } from '@/hooks/useEngine';
import { useLatest } from '@/hooks/useLatest';
import { useTileDrag, type DragSource, type DropTarget } from '@/hooks/useTileDrag';
import { cx } from '@/lib/cx';
import { loadGame, saveGame } from '@/lib/storage';
import { Board, type Cursor, type PendingTile, type ScoreBadge } from './Board';
import { BlankPicker, ConfirmDialog, GameOverDialog, HelpDialog, NewGameDialog } from './Dialogs';
import { Rack } from './Rack';
import { DifficultyControl, MoveLog, Scoreboard, TileTracker } from './Sidebar';
import { TileFace } from './TileFace';

/** Keep the computer's reply from feeling instantaneous. */
const AI_MIN_THINK_MS = 700;

/** Rendered on the server and until the saved game loads, so the layout doesn't jump. */
const PLACEHOLDER: GameState = {
  version: 1,
  board: createBoard(),
  bag: [],
  racks: { human: [], ai: [] },
  scores: { human: 0, ai: 0 },
  turn: 'human',
  history: [],
  scorelessTurns: 0,
  over: false,
  endReason: null,
  lastPlay: [],
  difficulty: DEFAULT_DIFFICULTY,
};

type DialogKind = 'new-game' | 'pass' | 'help' | 'game-over' | null;
type BlankPrompt = { index: number; tile: Tile; advance: Direction | null };
type Status = { tone: 'info' | 'error' | 'success' | 'muted'; content: ReactNode };

export default function Game() {
  const { engine, status: engineStatus } = useEngine();
  const [game, setGame] = useState<GameState | null>(null);
  /** Strength picked in the new-game and game-over dialogs. */
  const [nextDifficulty, setNextDifficulty] = useState(DEFAULT_DIFFICULTY);
  const [pending, setPending] = useState<PendingTile[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [blankPrompt, setBlankPrompt] = useState<BlankPrompt | null>(null);
  const [exchanging, setExchanging] = useState<Set<string> | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [thinking, setThinking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [flash, setFlash] = useState<{ text: string; id: number } | null>(null);
  const [check, setCheck] = useState<{ analysis: PlayAnalysis; invalid: string[] } | null>(null);

  const view = game ?? PLACEHOLDER;
  const ready = engineStatus === 'ready';
  const humanTurn = !!game && !game.over && game.turn === 'human';
  const canAct = humanTurn && ready && !submitting;

  /** Updates the game, ignoring (and logging) any rule violation instead of crashing the UI. */
  const update = useCallback((fn: (g: GameState) => GameState) => {
    setGame((g) => {
      if (!g) return g;
      try {
        return fn(g);
      } catch (error) {
        console.error(error);
        return g;
      }
    });
  }, []);

  // ---- Persistence -------------------------------------------------------

  useEffect(() => {
    setGame(loadGame() ?? newGame());
  }, []);

  useEffect(() => {
    if (game) saveGame(game);
  }, [game]);

  const difficultyLocked = !game || !canChangeDifficulty(game);
  const changeDifficulty = (value: number) => update((g) => withDifficulty(g, value));

  // ---- Derived placement state --------------------------------------------

  const pendingIds = useMemo(() => new Set(pending.map((p) => p.tileId)), [pending]);
  const rackTiles = useMemo(() => view.racks.human.filter((t) => !pendingIds.has(t.id)), [view.racks.human, pendingIds]);
  const placements = useMemo<Placement[]>(
    () => pending.map((p) => ({ row: rowOf(p.index), col: colOf(p.index), letter: p.letter, blank: p.blank })),
    [pending],
  );
  const analysis = useMemo(() => (placements.length ? analyzePlacement(view.board, placements) : null), [view.board, placements]);

  // Check the words of a geometrically valid placement against the dictionary as you build it.
  useEffect(() => {
    if (!analysis?.ok || !ready) return;
    let stale = false;
    const target = analysis.analysis;
    engine.current
      ?.invalidWords(target.words.map((w) => w.word))
      .then((invalid) => !stale && setCheck({ analysis: target, invalid: [...new Set(invalid)] }))
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [analysis, ready, engine]);

  const invalidWords = analysis?.ok && check?.analysis === analysis.analysis ? check.invalid : null;
  const invalidCells = useMemo(() => {
    const cells = new Set<number>();
    if (analysis?.ok && invalidWords?.length) {
      for (const w of analysis.analysis.words) if (invalidWords.includes(w.word)) w.cells.forEach((c) => cells.add(c));
    }
    return cells;
  }, [analysis, invalidWords]);

  const badge: ScoreBadge | null = analysis?.ok
    ? {
        index: Math.max(...pending.map((p) => p.index)),
        score: analysis.analysis.score,
        state: invalidWords === null ? 'checking' : invalidWords.length ? 'invalid' : 'valid',
      }
    : null;

  // ---- Computer's turn ----------------------------------------------------

  const gameRef = useLatest(game);
  const aiTurn = game && !game.over && game.turn === 'ai' ? game.history.length : null;

  useEffect(() => {
    const current = gameRef.current;
    const client = engine.current;
    if (aiTurn === null || !ready || !current || !client) return;

    let cancelled = false;
    setThinking(true);
    const started = performance.now();
    client
      .aiMove({
        board: current.board,
        rack: current.racks.ai.map((t) => t.letter),
        difficulty: current.difficulty,
        bagCount: current.bag.length,
        unseen: unseenTiles(current, 'ai'),
      })
      .then(async (decision) => {
        await wait(AI_MIN_THINK_MS - (performance.now() - started));
        if (!cancelled) update((g) => (g.turn === 'ai' && !g.over ? applyAiDecision(g, decision) : g));
      })
      .catch((error) => {
        if (cancelled) return;
        console.error(error);
        update((g) => (g.turn === 'ai' && !g.over ? applyPass(g, 'ai') : g));
      })
      .finally(() => !cancelled && setThinking(false));

    return () => {
      cancelled = true;
      setThinking(false);
    };
  }, [aiTurn, ready, engine, gameRef, update]);

  useEffect(() => {
    if (!game?.over) return;
    setNextDifficulty(gameRef.current?.difficulty ?? DEFAULT_DIFFICULTY);
    setDialog('game-over');
  }, [game?.over, gameRef]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 4000);
    return () => clearTimeout(timer);
  }, [flash]);

  const showFlash = (text: string) => setFlash({ text, id: Date.now() });

  // ---- Placing tiles ------------------------------------------------------

  const resetPlacement = () => {
    setPending([]);
    setCursor(null);
    setSelectedId(null);
    setExchanging(null);
    setBlankPrompt(null);
  };

  /** Puts a rack tile on a square. `advance` moves the typing cursor on to the next free square. */
  const place = (index: number, tile: Tile, letter?: string, advance: Direction | null = null) => {
    if (view.board[index]) return;
    if (tile.letter === BLANK && !letter) {
      setBlankPrompt({ index, tile, advance });
      return;
    }
    const next = [
      ...pending.filter((p) => p.index !== index && p.tileId !== tile.id),
      { index, tileId: tile.id, letter: letter ?? tile.letter, blank: tile.letter === BLANK },
    ];
    setPending(next);
    setSelectedId(null);
    if (advance) {
      const after = nextFreeSquare(view.board, new Set(next.map((p) => p.index)), index, advance);
      setCursor(after === null ? null : { index: after, dir: advance });
    }
  };

  const movePending = (from: number, to: number) => {
    if (from === to || view.board[to]) return;
    setPending((prev) => prev.map((p) => (p.index === from ? { ...p, index: to } : p.index === to ? { ...p, index: from } : p)));
  };

  const recall = (index: number) => setPending((prev) => prev.filter((p) => p.index !== index));

  const recallAll = () => {
    setPending([]);
    setCursor(null);
  };

  /** Moves a tile to a rack slot (index among the tiles currently shown on the rack). */
  const moveToRack = (tileId: string, slot: number) => {
    const stillPending = new Set([...pendingIds].filter((id) => id !== tileId));
    setPending((prev) => prev.filter((p) => p.tileId !== tileId));
    update((g) => {
      const rack = g.racks.human;
      const tile = rack.find((t) => t.id === tileId);
      if (!tile) return g;
      const others = rack.filter((t) => t.id !== tileId);
      const shown = others.filter((t) => !stillPending.has(t.id));
      shown.splice(Math.min(slot, shown.length), 0, tile);
      return { ...g, racks: { ...g.racks, human: [...shown, ...others.filter((t) => stillPending.has(t.id))] } };
    });
  };

  const shuffleRack = () => update((g) => ({ ...g, racks: { ...g.racks, human: shuffle(g.racks.human) } }));

  const typeLetter = (letter: string) => {
    if (!cursor) return;
    const taken = new Set(pending.map((p) => p.index));
    const index = view.board[cursor.index] || taken.has(cursor.index) ? nextFreeSquare(view.board, taken, cursor.index, cursor.dir) : cursor.index;
    if (index === null) return;
    const tile = rackTiles.find((t) => t.letter === letter) ?? rackTiles.find((t) => t.letter === BLANK);
    if (!tile) return showFlash(`You don't have ${/^[AEIOU]/.test(letter) ? 'an' : 'a'} ${letter}.`);
    place(index, tile, letter, cursor.dir);
  };

  const undoLast = () => {
    const last = pending[pending.length - 1];
    if (!last) return;
    setPending(pending.slice(0, -1));
    setCursor((c) => ({ index: last.index, dir: c?.dir ?? 'H' }));
  };

  const moveCursor = (key: string) => {
    if (!cursor) return;
    const step: Record<string, [number, number, Direction]> = {
      ArrowUp: [-1, 0, 'V'],
      ArrowDown: [1, 0, 'V'],
      ArrowLeft: [0, -1, 'H'],
      ArrowRight: [0, 1, 'H'],
    };
    const [dr, dc, dir] = step[key];
    const row = rowOf(cursor.index) + dr;
    const col = colOf(cursor.index) + dc;
    if (inBounds(row, col)) setCursor({ index: cellIndex(row, col), dir });
  };

  // ---- Turn actions -------------------------------------------------------

  const submit = async () => {
    if (!canAct || !analysis) return;
    if (!analysis.ok) return showFlash(analysis.error);
    const client = engine.current;
    if (!client) return;
    setSubmitting(true);
    try {
      const invalid = [...new Set(await client.invalidWords(analysis.analysis.words.map((w) => w.word)))];
      if (invalid.length) {
        return showFlash(
          invalid.length === 1 ? `${invalid[0]} is not in the dictionary.` : `Not in the dictionary: ${invalid.join(', ')}.`,
        );
      }
      update((g) => applyPlay(g, 'human', placements, analysis.analysis));
      resetPlacement();
    } catch (error) {
      console.error(error);
      showFlash('Something went wrong checking that word. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const startExchange = () => {
    resetPlacement();
    setExchanging(new Set());
  };

  const confirmExchange = () => {
    if (!exchanging?.size) return;
    const ids = [...exchanging];
    update((g) => applyExchange(g, 'human', ids));
    setExchanging(null);
  };

  const pass = () => {
    update((g) => applyPass(g, 'human'));
    resetPlacement();
    setDialog(null);
  };

  const startNewGame = (difficulty: number) => {
    setGame(newGame(Math.random, difficulty));
    resetPlacement();
    setFlash(null);
    setDialog(null);
  };

  const requestNewGame = () => {
    if (!game) return;
    // Nothing played yet: just deal again (the strength slider is still live in the sidebar).
    if (canChangeDifficulty(game)) return startNewGame(game.difficulty);
    setNextDifficulty(game.difficulty);
    setDialog('new-game');
  };

  // ---- Input handlers -----------------------------------------------------

  const onSquareClick = (index: number) => {
    if (!canAct || exchanging || view.board[index]) return;
    if (pending.some((p) => p.index === index)) return recall(index);
    const selected = selectedId && rackTiles.find((t) => t.id === selectedId);
    if (selected) return place(index, selected);
    setCursor((c) => (c?.index === index ? { index, dir: c.dir === 'H' ? 'V' : 'H' } : { index, dir: 'H' }));
  };

  const onRackTileClick = (tile: Tile) => {
    if (exchanging) {
      const next = new Set(exchanging);
      if (next.has(tile.id)) next.delete(tile.id);
      else next.add(tile.id);
      return setExchanging(next);
    }
    if (!canAct) return;
    if (cursor) {
      const taken = new Set(pending.map((p) => p.index));
      const index = view.board[cursor.index] || taken.has(cursor.index) ? nextFreeSquare(view.board, taken, cursor.index, cursor.dir) : cursor.index;
      if (index !== null) place(index, tile, undefined, cursor.dir);
      return;
    }
    setSelectedId((id) => (id === tile.id ? null : tile.id));
  };

  const onDrop = (source: DragSource, target: DropTarget) => {
    if (source.kind === 'rack') {
      const tile = rackTiles.find((t) => t.id === source.tileId);
      if (!tile) return;
      if (target?.kind === 'square' && canAct) place(target.index, tile, undefined, cursor?.index === target.index ? cursor.dir : null);
      else if (target?.kind === 'rack') moveToRack(tile.id, target.slot);
      return;
    }
    const tile = pending.find((p) => p.index === source.index);
    if (!tile) return;
    if (target?.kind === 'square') movePending(source.index, target.index);
    else if (target?.kind === 'rack') moveToRack(tile.tileId, target.slot);
    else recall(source.index);
  };

  const drag = useTileDrag(onDrop);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || dialog || blankPrompt) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select')) return;
    if (target?.closest('button') && (e.key === 'Enter' || e.key === ' ')) return;

    if (e.key === 'Escape') {
      if (exchanging) setExchanging(null);
      else if (pending.length) recallAll();
      else {
        setCursor(null);
        setSelectedId(null);
      }
      return;
    }
    if (!canAct) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (exchanging) confirmExchange();
      else void submit();
    } else if (exchanging) {
      return;
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      undoLast();
    } else if (e.key.startsWith('Arrow') && cursor) {
      e.preventDefault();
      moveCursor(e.key);
    } else if (/^[a-z]$/i.test(e.key) && cursor) {
      e.preventDefault();
      typeLetter(e.key.toUpperCase());
    }
  };

  const keyHandler = useLatest(onKeyDown);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [keyHandler]);

  // ---- Status line --------------------------------------------------------

  const status = ((): Status => {
    if (engineStatus === 'error') return { tone: 'error', content: "Couldn't load the dictionary. Refresh to try again." };
    if (flash) return { tone: 'error', content: flash.text };
    if (!game) return { tone: 'muted', content: 'Setting up…' };
    if (game.over) {
      const w = winner(game);
      return { tone: 'info', content: w === 'tie' ? "Game over — it's a tie." : `Game over — ${w === 'human' ? 'you' : 'the computer'} won.` };
    }
    if (!ready) return { tone: 'muted', content: 'Loading dictionary…' };
    if (game.turn === 'ai') return { tone: 'muted', content: 'Computer is thinking…' };
    if (exchanging) return { tone: 'info', content: 'Choose the tiles to swap, then confirm.' };
    if (analysis && !analysis.ok) return { tone: 'muted', content: analysis.error };
    if (analysis?.ok) {
      const main = analysis.analysis.words[0];
      const extra = analysis.analysis.words.length - 1;
      return {
        tone: invalidWords?.length ? 'error' : invalidWords ? 'success' : 'info',
        content: (
          <>
            <strong>{main.display}</strong> {analysis.analysis.position} · {analysis.analysis.score} pts
            {extra > 0 && ` (+${extra} more word${extra > 1 ? 's' : ''})`}
            {invalidWords?.length ? ` — not a word: ${invalidWords.join(', ')}` : ''}
          </>
        ),
      };
    }
    const last = [...game.history].reverse().find((m) => m.player === 'ai');
    return { tone: 'info', content: last && game.history.at(-1) === last ? `${describeAiMove(last)} Your turn.` : 'Your turn.' };
  })();

  const unseen = useMemo(() => (game ? unseenTiles(game, 'human') : []), [game]);
  const playScore = canAct && analysis?.ok && invalidWords?.length === 0 ? analysis.analysis.score : null;

  return (
    <div className={cx('app', drag.ghost && 'app-dragging')}>
      <header className="header">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            T
          </span>
          Tiles
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-ghost" onClick={() => setDialog('help')}>
            How to play
          </button>
          <button type="button" className="btn" onClick={requestNewGame}>
            New game
          </button>
        </div>
      </header>

      <main className="layout">
        <div className="area-score">
          <Scoreboard game={view} thinking={thinking} difficulty={view.difficulty} />
        </div>

        <section className="area-play">
          <Board
            board={view.board}
            pending={pending}
            recent={view.lastPlay}
            cursor={canAct ? cursor : null}
            badge={badge}
            invalidCells={invalidCells}
            onSquareClick={onSquareClick}
            onPendingPointerDown={(e, tile) => canAct && drag.startDrag(e, { kind: 'board', index: tile.index }, tile)}
            zoomTaps={!selectedId && !exchanging}
            onZoomToggle={() => setCursor(null)}
          />

          <p className={cx('status', `status-${status.tone}`)} role="status" aria-live="polite">
            {status.content}
          </p>

          <Rack
            tiles={rackTiles}
            selectedId={selectedId}
            exchangeSelection={exchanging}
            onTileClick={onRackTileClick}
            onTilePointerDown={(e, tile) => !exchanging && game && drag.startDrag(e, { kind: 'rack', tileId: tile.id }, { letter: tile.letter, blank: false })}
          />

          <div className="actions">
            {exchanging ? (
              <>
                <button type="button" className="btn" onClick={() => setExchanging(null)}>
                  Cancel
                </button>
                <button type="button" className="btn btn-primary" disabled={!exchanging.size || !canAct} onClick={confirmExchange}>
                  Swap {exchanging.size || ''} tile{exchanging.size === 1 ? '' : 's'}
                </button>
              </>
            ) : (
              <>
                <div className="actions-group">
                  <button type="button" className="btn" onClick={shuffleRack} disabled={!game || rackTiles.length < 2}>
                    Shuffle
                  </button>
                  <button type="button" className="btn" onClick={recallAll} disabled={!pending.length}>
                    Recall
                  </button>
                </div>
                <div className="actions-group">
                  <button
                    type="button"
                    className="btn"
                    onClick={startExchange}
                    disabled={!canAct || !canExchange(view)}
                    title={canExchange(view) ? 'Swap tiles with the bag' : 'Needs at least 7 tiles in the bag'}
                  >
                    Swap
                  </button>
                  <button type="button" className="btn" onClick={() => setDialog('pass')} disabled={!canAct}>
                    Pass
                  </button>
                  <button type="button" className="btn btn-primary btn-play" onClick={() => void submit()} disabled={!canAct || !pending.length}>
                    {playScore === null ? 'Play' : `Play · ${playScore}`}
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        <aside className="area-side">
          <DifficultyControl
            value={view.difficulty}
            locked={difficultyLocked}
            onChange={changeDifficulty}
            onNewGame={requestNewGame}
          />
          <TileTracker unseen={unseen} bagCount={view.bag.length} />
          <MoveLog history={view.history} />
        </aside>
      </main>

      {drag.ghost && (
        <div
          ref={drag.ghostRef}
          className="drag-ghost"
          style={
            {
              width: drag.ghost.size,
              height: drag.ghost.size,
              transform: `translate(${drag.ghost.x - drag.ghost.size / 2}px, ${drag.ghost.y - drag.ghost.size / 2}px)`,
              '--tile-size': `${drag.ghost.size}px`,
            } as CSSProperties
          }
        >
          <TileFace letter={drag.ghost.letter} blank={drag.ghost.blank} />
        </div>
      )}

      <BlankPicker
        open={!!blankPrompt}
        onCancel={() => setBlankPrompt(null)}
        onPick={(letter) => {
          if (blankPrompt) place(blankPrompt.index, blankPrompt.tile, letter, blankPrompt.advance);
          setBlankPrompt(null);
        }}
      />
      <NewGameDialog
        open={dialog === 'new-game'}
        inProgress={!!game && !game.over && game.history.length > 0}
        difficulty={nextDifficulty}
        onDifficultyChange={setNextDifficulty}
        onStart={() => startNewGame(nextDifficulty)}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'pass'}
        title="Pass your turn?"
        body="You'll score nothing this turn. Six scoreless turns in a row end the game."
        confirmLabel="Pass"
        onConfirm={pass}
        onCancel={() => setDialog(null)}
      />
      <HelpDialog open={dialog === 'help'} onClose={() => setDialog(null)} />
      {game && (
        <GameOverDialog
          open={dialog === 'game-over'}
          game={game}
          nextDifficulty={nextDifficulty}
          onNextDifficultyChange={setNextDifficulty}
          onClose={() => setDialog(null)}
          onNewGame={() => startNewGame(nextDifficulty)}
        />
      )}
    </div>
  );
}

function nextFreeSquare(board: BoardCells, taken: Set<number>, from: number, dir: Direction): number | null {
  let row = rowOf(from);
  let col = colOf(from);
  do {
    if (dir === 'H') col++;
    else row++;
    if (!inBounds(row, col)) return null;
  } while (board[cellIndex(row, col)] || taken.has(cellIndex(row, col)));
  return cellIndex(row, col);
}

function describeAiMove(move: MoveRecord): string {
  switch (move.kind) {
    case 'play':
      return `Computer played ${move.word} for ${move.score}.`;
    case 'exchange':
      return `Computer swapped ${move.count} tile${move.count === 1 ? '' : 's'}.`;
    case 'pass':
      return 'Computer passed.';
    default:
      return '';
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}
