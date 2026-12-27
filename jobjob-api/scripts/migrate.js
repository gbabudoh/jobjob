/**
 * Applies schema.sql to the database in DATABASE_URL.
 * Usage: npm run migrate
 */
require('dotenv').config();
process.env.DB_QUERY_SECONDS = '0'; // changing a large table may take a while
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');
const { matchPlace, isRemote } = require('../src/utils/places');

/** Roles posted before the places list existed: work out where their typed location is. */
async function placeOldRoles() {
  const { rows } = await pool.query('SELECT id, location FROM jobs WHERE nation IS NULL AND NOT is_remote');
  let placed = 0;
  for (const { id, location } of rows) {
    const place = isRemote(location) ? null : matchPlace(location);
    if (!place && !isRemote(location)) continue;
    await pool.query('UPDATE jobs SET is_remote = $2, nation = $3, region = $4, town = $5 WHERE id = $1', [
      id, !place, place?.nation ?? null, place?.region ?? null, place?.town ?? null,
    ]);
    placed++;
  }
  if (rows.length) console.log(`[migrate] matched ${placed} of ${rows.length} roles to a UK place.`);
}

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8');
  try {
    await pool.query(sql);
    await placeOldRoles();
    console.log('[migrate] schema applied successfully.');
  } catch (err) {
    console.error('[migrate] failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
