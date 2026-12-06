/**
 * Creates (or promotes) a JOBJOB admin account.
 *
 *   node scripts/create-admin.js you@example.com "StrongPassword123" "Your Name"
 *
 * If the email already exists the account is promoted to admin and its
 * password reset to the one supplied.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

// Credentials may come from argv or, preferably, from the environment:
// a password in argv is visible to anything that can list processes.
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME=... node scripts/create-admin.js
const [argEmail, argPassword, ...argName] = process.argv.slice(2);
const email = argEmail || process.env.ADMIN_EMAIL;
const password = argPassword || process.env.ADMIN_PASSWORD;
const fullName = (argName.join(' ') || process.env.ADMIN_NAME || '').trim();

if (!email || !password) {
  console.error('Usage: node scripts/create-admin.js <email> <password> [full name]');
  console.error('   or: ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME=... node scripts/create-admin.js');
  process.exit(1);
}
if (password.length < 10) {
  console.error('Admin passwords must be at least 10 characters.');
  process.exit(1);
}

(async () => {
  try {
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, role, full_name)
       VALUES ($1, $2, 'admin', $3)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role          = 'admin',
         status        = 'active',
         full_name     = COALESCE(EXCLUDED.full_name, users.full_name)
       RETURNING id, email, full_name, role, created_at`,
      [email.trim().toLowerCase(), hash, (fullName || 'Administrator').trim()]
    );
    const u = rows[0];
    console.log('\n  Admin ready');
    console.log('  ------------------------------------');
    console.log('  name  :', u.full_name);
    console.log('  email :', u.email);
    console.log('  role  :', u.role);
    console.log('\n  Sign in at <your api url>/admin\n');
  } catch (err) {
    console.error('Failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
