/**
 * Checks what happens when JOBJOB is busy. Needs no server or database:
 *   node test-busy.js
 */
const zlib = require('zlib');
const cache = require('./src/utils/cache');
const { isBusy, turnAwayWhenFull, MAX_WAITING } = require('./src/utils/busy');

let passed = 0;
let failed = 0;
const ok = (name, good) => {
  good ? passed++ : failed++;
  console.log(`  ${good ? 'PASS' : 'FAIL'}  ${name}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (entry) => JSON.parse(entry.json);
const slowQuery = Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });

(async () => {
  let loads = 0;
  const load = async () => {
    await wait(20);
    return { n: ++loads };
  };

  const crowd = await Promise.all(Array.from({ length: 500 }, () => cache.remember('a', 0.2, load)));
  ok('500 visitors at once cost one load', loads === 1 && crowd.every((e) => read(e).n === 1));
  await cache.remember('a', 0.2, load);
  ok('the next visitor is answered from memory', loads === 1);
  await wait(220);
  ok('it is loaded again after its time', read(await cache.remember('a', 0.2, load)).n === 2);
  cache.clear();
  ok('a change shows at once', read(await cache.remember('a', 60, load)).n === 3);

  const early = cache.remember('b', 60, load);
  cache.clear();
  const after = await cache.remember('b', 60, load);
  await early;
  ok('an answer loaded before a change is not kept', read(await cache.remember('b', 60, load)).n === read(after).n);

  await cache.remember('c', 0, async () => 'last good');
  const fail = (err) => async () => { throw err; };
  ok('the last good answer is used while busy', read(await cache.remember('c', 0, fail(slowQuery))) === 'last good');
  const real = await cache.remember('c', 0, fail(new Error('a bug'))).catch((e) => e.message);
  ok('other errors are not hidden', real === 'a bug');
  ok('nothing to fall back on: says busy', isBusy(await cache.remember('d', 0, fail(slowQuery)).catch((e) => e)));

  const long = await cache.remember('e', 60, async () => 'x'.repeat(50000));
  const sent = {};
  const res = {
    type: () => res, vary: () => res, send: (b) => { sent.body = b; return res; },
    set: (k, v) => { sent[k] = v; return res; },
  };
  cache.send({ acceptsEncodings: () => 'gzip' }, res, long);
  ok('long answers are shrunk', sent['Content-Encoding'] === 'gzip' && sent.body.length < 1000 &&
    JSON.parse(zlib.gunzipSync(sent.body)).length === 50000);

  const ask = (waitingCount, method, path) => {
    let status = 'served';
    const r = { set: () => r, status: (s) => { status = s; return r; }, json: () => r };
    turnAwayWhenFull({ waitingCount })({ method, path }, r, () => {});
    return status;
  };
  ok('requests are served normally', ask(0, 'GET', '/messages') === 'served');
  ok('a full queue turns requests away', ask(MAX_WAITING, 'GET', '/messages') === 503);
  ok('the job list still works', ask(MAX_WAITING, 'GET', '/jobs') === 'served');
  ok('posting a job does not', ask(MAX_WAITING, 'POST', '/jobs') === 503);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
