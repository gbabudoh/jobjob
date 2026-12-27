const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  console.error('[jobjob-api] FATAL: DATABASE_URL is not set. Copy .env.example to .env.');
  process.exit(1);
}

/** A whole number from the environment, or the default. 0 means no limit. */
const setting = (name, fallback) => {
  const n = Number.parseInt(process.env[name], 10);
  return n >= 0 ? n : fallback;
};

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // For each copy of the API. Together they must stay under the database's own limit.
  max: setting('DB_POOL_MAX', 10) || 10,
  // Give up rather than hang: on waiting for a free connection, and on a slow query.
  connectionTimeoutMillis: 5000,
  statement_timeout: setting('DB_QUERY_SECONDS', 8) * 1000,
  idleTimeoutMillis: 30000,
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => console.error('[pg] idle client error', err.message));

/** Run a parameterised query. */
const query = (text, params) => pool.query(text, params);

/** Run a set of statements inside a single transaction. */
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {}); // keep the first error
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction };
