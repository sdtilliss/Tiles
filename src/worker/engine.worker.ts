// Runs off the main thread: owns the dictionary and the AI so the UI never stalls.

import { chooseMove } from '@/engine/ai';
import { Lexicon } from '@/engine/lexicon';
import type { WorkerRequest, WorkerResponse } from './protocol';

// The project compiles against the DOM lib, which types `self` as Window; describe the worker scope we use.
const scope = self as unknown as {
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

const lexicon = loadDictionary().then((text) => Lexicon.fromText(text));

async function loadDictionary(): Promise<string> {
  try {
    const res = await fetch('/dictionary.txt');
    if (!res.ok) throw new Error(`Dictionary request failed (${res.status})`);
    return await res.text();
  } catch (error) {
    // Offline, and this worker's request didn't go through the service worker: read its cached copy directly.
    const cached = typeof caches === 'undefined' ? undefined : await caches.match('/dictionary.txt');
    if (cached) return cached.text();
    throw error;
  }
}

lexicon.then(
  () => scope.postMessage({ type: 'ready' }),
  (error: unknown) => scope.postMessage({ type: 'load-error', error: String(error) }),
);

scope.onmessage = async (event) => {
  const request = event.data;
  try {
    const lex = await lexicon;
    switch (request.type) {
      case 'validate':
        scope.postMessage({ type: 'result', id: request.id, result: request.words.filter((w) => !lex.has(w)) });
        break;
      case 'ai-move':
        scope.postMessage({ type: 'result', id: request.id, result: chooseMove(lex, request.request) });
        break;
    }
  } catch (error) {
    scope.postMessage({ type: 'error', id: request.id, error: String(error) });
  }
};
