import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useLatest } from './useLatest';

export type DragSource = { kind: 'rack'; tileId: string } | { kind: 'board'; index: number };
export type DropTarget = { kind: 'square'; index: number } | { kind: 'rack'; slot: number } | null;

export interface DragGhost {
  letter: string;
  blank: boolean;
  size: number;
  x: number;
  y: number;
}

const DRAG_THRESHOLD = 6;

/**
 * Pointer-based drag and drop for tiles (mouse, pen and touch alike).
 * Taps are left to the element's onClick; this only takes over once the
 * pointer moves past a small threshold. Drop targets are found by
 * hit-testing for [data-square] and [data-slot] / [data-rack] elements.
 */
export function useTileDrag(onDrop: (source: DragSource, target: DropTarget) => void) {
  const ghostRef = useRef<HTMLDivElement>(null);
  const [ghost, setGhost] = useState<DragGhost | null>(null);
  const onDropRef = useLatest(onDrop);

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, source: DragSource, face: { letter: string; blank: boolean }) => {
      if (event.button !== 0) return;
      const origin = event.currentTarget;
      const size = origin.getBoundingClientRect().width;
      const { pointerId, clientX: startX, clientY: startY } = event;
      let dragging = false;
      let hovered: Element | null = null;

      const move = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        if (!dragging) {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD) return;
          dragging = true;
          origin.classList.add('drag-origin');
          document.body.classList.add('dragging');
          setGhost({ ...face, size, x: e.clientX, y: e.clientY });
        }
        e.preventDefault();
        if (ghostRef.current) {
          ghostRef.current.style.transform = `translate(${e.clientX - size / 2}px, ${e.clientY - size / 2}px)`;
        }
        const target = targetElement(e.clientX, e.clientY);
        if (target !== hovered) {
          hovered?.classList.remove('drop-hover');
          target?.classList.add('drop-hover');
          hovered = target;
        }
      };

      const end = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        hovered?.classList.remove('drop-hover');
        origin.classList.remove('drag-origin');
        document.body.classList.remove('dragging');
        if (!dragging) return;
        setGhost(null);
        suppressNextClick();
        onDropRef.current(source, e.type === 'pointerup' ? resolveTarget(e.clientX, e.clientY) : null);
      };

      window.addEventListener('pointermove', move, { passive: false });
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    },
    [onDropRef],
  );

  return { startDrag, ghost, ghostRef };
}

function targetElement(x: number, y: number): HTMLElement | null {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-square], [data-slot]') ?? null;
}

function resolveTarget(x: number, y: number): DropTarget {
  const hit = document.elementFromPoint(x, y);
  const square = hit?.closest<HTMLElement>('[data-square]');
  if (square) return { kind: 'square', index: Number(square.dataset.square) };
  const slot = hit?.closest<HTMLElement>('[data-slot]');
  if (slot) return { kind: 'rack', slot: Number(slot.dataset.slot) };
  if (hit?.closest('[data-rack]')) return { kind: 'rack', slot: Number.POSITIVE_INFINITY };
  return null;
}

/** A drag that ends where it started still fires a click; swallow it. */
function suppressNextClick() {
  const swallow = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}
