import type { AiDecision, AiRequest } from '@/engine/ai';
import type { WorkerRequest, WorkerResponse } from './protocol';

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };
type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

/** Promise-based wrapper around the engine worker. */
export class EngineClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;

  constructor(onStatus: (status: 'ready' | { error: string }) => void) {
    this.worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'ready') return onStatus('ready');
      if (message.type === 'load-error') return onStatus({ error: message.error });
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.type === 'result') pending.resolve(message.result);
      else pending.reject(new Error(message.error));
    };
    this.worker.onerror = (event) => onStatus({ error: event.message || 'Engine failed to start.' });
  }

  /** Returns the words that are not in the dictionary. */
  invalidWords(words: string[]): Promise<string[]> {
    return this.send({ type: 'validate', words }) as Promise<string[]>;
  }

  aiMove(request: AiRequest): Promise<AiDecision> {
    return this.send({ type: 'ai-move', request }) as Promise<AiDecision>;
  }

  terminate(): void {
    this.worker.terminate();
    for (const { reject } of this.pending.values()) reject(new Error('Engine stopped.'));
    this.pending.clear();
  }

  private send(message: DistributiveOmit<WorkerRequest, 'id'>): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...message, id } as WorkerRequest);
    });
  }
}
