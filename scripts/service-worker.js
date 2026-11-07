// Offline support for Tiles. This is a template: scripts/build-service-worker.mjs fills in
// BUILD after `next build` and writes the result to public/sw.js.
//
// - The page is network-first, so the web version always gets the latest deploy, with the
//   cached copy as the fallback when there's no connection (or it's too slow to wait for).
// - Build assets are content-hashed, so they're cache-first; the dictionary has its own cache,
//   keyed by its contents, so a code deploy doesn't re-download 2 MB of words.

/** @type {{ version: string, dictionaryVersion: string, assets: string[] }} */
const BUILD = __BUILD__;

const PREFIX = 'tiles-';
const SHELL_CACHE = `${PREFIX}shell-${BUILD.version}`;
const DICTIONARY_CACHE = `${PREFIX}dictionary-${BUILD.dictionaryVersion}`;
const PAGE = '/';
const DICTIONARY = '/dictionary.txt';
const NETWORK_TIMEOUT_MS = 4000;
const precached = new Set(BUILD.assets);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      await shell.addAll([PAGE, ...BUILD.assets].map((url) => new Request(url, { cache: 'reload' })));
      const dictionary = await caches.open(DICTIONARY_CACHE);
      if (!(await dictionary.match(DICTIONARY))) await dictionary.add(new Request(DICTIONARY, { cache: 'reload' }));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const current = new Set([SHELL_CACHE, DICTIONARY_CACHE]);
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && !current.has(name)) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(page(event, url));
  } else if (url.pathname === DICTIONARY) {
    event.respondWith(cacheFirst(DICTIONARY_CACHE, DICTIONARY, request));
  } else if (precached.has(url.pathname) || url.pathname.startsWith('/_next/static/')) {
    // Keyed by path: the worker chunk is requested with a ?params=… bootstrap query.
    event.respondWith(cacheFirst(SHELL_CACHE, url.pathname, request));
  }
});

async function page(event, url) {
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(event.request).then((response) => {
    if (response.ok && url.pathname === PAGE) cache.put(PAGE, response.clone()).catch(() => {});
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  try {
    return await Promise.race([
      network,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS)),
    ]);
  } catch {
    return (await cache.match(PAGE)) ?? network;
  }
}

async function cacheFirst(cacheName, key, request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(key);
  // A cached response carries the URL it was stored under (no query). Re-wrap it so it takes the
  // request's URL instead: the worker chunk reads its bootstrap config from location.search.
  if (cached) return new Response(cached.body, cached);
  const response = await fetch(request);
  if (response.ok) cache.put(key, response.clone()).catch(() => {});
  return response;
}
