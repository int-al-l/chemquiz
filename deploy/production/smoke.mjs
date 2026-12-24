// Run from the unpacked release with a disposable database, via node --input-type=module.
import assert from 'node:assert/strict';
await import('./server/index.js');
const get = path => fetch('http://127.0.0.1:13000' + path, {signal: AbortSignal.timeout(6000)});
assert.equal((await (await get('/revision.txt')).text()).trim(), process.env.GITHUB_SHA);
assert.equal((await (await get('/api/me')).json()).demo, false);
assert.ok((await (await get('/api/decks')).json()).explore.some(d => d.total > 0));
assert.equal((await get('/auth/demo')).status, 404);
assert.ok((await (await get('/join')).text()).includes('/assets/'));
console.log('Clean install passed, demo auth disabled.');
process.exit(0);
