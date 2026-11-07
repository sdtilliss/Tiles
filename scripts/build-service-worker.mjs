// Writes public/sw.js: the offline service worker (scripts/service-worker.js) with this build's
// files baked in. Runs right after `next build` (see the "build" script in package.json), so the
// list always matches the hashed chunk names of the deploy it ships with.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const staticDir = join(root, '.next', 'static');
const CACHEABLE = /\.(js|css|woff2?|svg|png|ico)$/;

// Served by app routes or public/, needed to start and install the app.
const APP_FILES = ['/manifest.webmanifest', '/icon.svg', '/apple-icon.png', '/icons/icon-192.png', '/icons/icon-512.png'];

const assets = [
  ...APP_FILES,
  ...walk(staticDir)
    .filter((file) => CACHEABLE.test(file))
    .map((file) => `/_next/static/${relative(staticDir, file).split(sep).join('/')}`)
    .sort(),
];

const template = readFileSync(join(root, 'scripts', 'service-worker.js'), 'utf8');
const build = {
  version: hash(template + assets.join('\n')),
  dictionaryVersion: hash(readFileSync(join(root, 'public', 'dictionary.txt'))),
  assets,
};
writeFileSync(join(root, 'public', 'sw.js'), template.replace('__BUILD__', () => JSON.stringify(build, null, 2)));
console.log(`Service worker: ${assets.length} files cached for offline play (build ${build.version}).`);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

function hash(data) {
  return createHash('sha256').update(data).digest('hex').slice(0, 12);
}
