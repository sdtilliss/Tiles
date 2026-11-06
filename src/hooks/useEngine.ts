import { useEffect, useRef, useState, type RefObject } from 'react';
import { EngineClient } from '@/worker/client';

export type EngineStatus = 'loading' | 'ready' | 'error';

/** Starts the engine worker (dictionary + AI) for the lifetime of the component. */
export function useEngine(): { engine: RefObject<EngineClient | null>; status: EngineStatus } {
  const engine = useRef<EngineClient | null>(null);
  const [status, setStatus] = useState<EngineStatus>('loading');

  useEffect(() => {
    const client = new EngineClient((next) => {
      if (next !== 'ready') console.error('Engine failed to load:', next.error);
      setStatus(next === 'ready' ? 'ready' : 'error');
    });
    engine.current = client;
    return () => {
      client.terminate();
      engine.current = null;
    };
  }, []);

  return { engine, status };
}
