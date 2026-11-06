import { useLayoutEffect, useRef, type RefObject } from 'react';

/** A ref that always holds the latest value, for use in long-lived callbacks and effects. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
