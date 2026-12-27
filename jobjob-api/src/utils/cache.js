/**
 * Remembers the answers everyone asks for (the job list, categories, banners)
 * for a few seconds, so a rush of visitors costs the database one query, not
 * one each. Only for answers that are the same for every visitor.
 *
 * Each copy of the API has its own memory. clear() is called when a listing
 * changes, so this copy is right at once and any other within `seconds`.
 */
const zlib = require('zlib');
const { promisify } = require('util');
const { isBusy } = require('./busy');

const gzip = promisify(zlib.gzip);

const MAX_BYTES = 20 * 1024 * 1024;
const GZIP_FROM = 1024;
/** How old an answer may be and still be used when the database is overloaded. */
const STALE_MS = 60 * 1000;

const entries = new Map(); // key -> { json, gz, size, at, until }
const loading = new Map(); // key -> Promise of an entry
let bytes = 0;
let version = 0;

function drop(key) {
  bytes -= entries.get(key)?.size || 0;
  entries.delete(key);
}

function keep(key, entry) {
  drop(key);
  if (entry.size > MAX_BYTES) return;
  entries.set(key, entry);
  bytes += entry.size;
  for (const oldest of entries.keys()) {
    if (bytes <= MAX_BYTES) break;
    drop(oldest);
  }
}

async function build(key, seconds, load) {
  const startedAt = version;
  const json = Buffer.from(JSON.stringify(await load()));
  const gz = json.length >= GZIP_FROM ? await gzip(json) : null;
  const now = Date.now();
  const entry = { json, gz, size: json.length + (gz?.length || 0) + 2 * key.length + 200, at: now, until: now + seconds * 1000 };
  // Something changed while this was loading: use it once, do not remember it.
  if (startedAt === version) keep(key, entry);
  return entry;
}

/** The remembered answer for `key`, or a fresh one. Visitors arriving together share one load. */
async function remember(key, seconds, load) {
  const known = entries.get(key);
  if (known && known.until > Date.now()) return known;

  let job = loading.get(key);
  if (!job) {
    job = build(key, seconds, load).finally(() => {
      if (loading.get(key) === job) loading.delete(key);
    });
    loading.set(key, job);
  }
  try {
    return await job;
  } catch (err) {
    const last = entries.get(key);
    if (last && isBusy(err) && Date.now() - last.at < STALE_MS) return last;
    throw err;
  }
}

/** Sends an entry, compressed when the caller can read that. */
function send(req, res, entry) {
  res.type('json').vary('Accept-Encoding');
  if (entry.gz && req.acceptsEncodings('gzip')) {
    res.set('Content-Encoding', 'gzip');
    return res.send(entry.gz);
  }
  return res.send(entry.json);
}

function clear() {
  version++;
  entries.clear();
  loading.clear();
  bytes = 0;
}

module.exports = { remember, send, clear };
