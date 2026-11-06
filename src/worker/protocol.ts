import type { AiRequest } from '@/engine/ai';

export type WorkerRequest =
  | { type: 'validate'; id: number; words: string[] }
  | { type: 'ai-move'; id: number; request: AiRequest };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'load-error'; error: string }
  | { type: 'result'; id: number; result: unknown }
  | { type: 'error'; id: number; error: string };
