// Copies lessons/ (with index.json) and tunings/ from ../valiha-library into app/.
// The app keeps this copy for the first offline run (docs/ARCHITECTURE.md).
// Run: npm run sync
import fs from 'node:fs';

const LIBRARY = new URL('../../valiha-library/', import.meta.url);
const APP = new URL('../app/', import.meta.url);
const DIRS = ['lessons', 'tunings'];

for (const dir of DIRS) {
  const src = new URL(`${dir}/`, LIBRARY);
  if (!fs.existsSync(src)) throw new Error(`Not found: ${src.pathname}. Clone valiha-library next to valiha.`);
}
for (const dir of DIRS) {
  const dest = new URL(`${dir}/`, APP);
  fs.rmSync(dest, { recursive: true, force: true }); // A lesson removed from the library leaves the app too.
  fs.cpSync(new URL(`${dir}/`, LIBRARY), dest, { recursive: true });
}
console.log(`${DIRS.join(' and ')} copied from ${LIBRARY.pathname} to ${APP.pathname}`);
