const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const { asyncRoute } = require('../utils/validate');
const { hashCode, sameHash, MAX_ATTEMPTS } = require('../utils/resetCode');

const router = express.Router();

const cleanEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

// POST /api/auth/forgot-password — puts a request in front of the admins.
// The reply never reveals whether the email has an account. Admins and
// social-only accounts (no password to reset) are left out quietly.
router.post(
  '/forgot-password',
  asyncRoute(async (req, res) => {
    const email = cleanEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'Enter your email address.' });

    // A repeat request must not cancel a code that has already been issued.
    await query(
      `INSERT INTO password_resets (user_id)
       SELECT id FROM users
        WHERE email = $1 AND role <> 'admin' AND status = 'active' AND password_hash IS NOT NULL
       ON CONFLICT (user_id) DO UPDATE SET requested_at = now()`,
      [email]
    );
    res.json({ success: true });
  })
);

// POST /api/auth/reset-password — { email, code, password }
router.post(
  '/reset-password',
  asyncRoute(async (req, res) => {
    const email = cleanEmail(req.body.email);
    const { code, password } = req.body;
    if (!email || typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Enter your email and the code you were sent.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    // Counting the attempt and reading the code is one statement, so parallel
    // guesses cannot get past the limit.
    const { rows } = await query(
      `UPDATE password_resets r SET attempts = attempts + 1
         FROM users u
        WHERE r.user_id = u.id AND u.email = $1 AND u.role <> 'admin'
          AND r.code_hash IS NOT NULL AND r.expires_at > now() AND r.attempts < $2
      RETURNING r.user_id, r.code_hash`,
      [email, MAX_ATTEMPTS]
    );
    const reset = rows[0];
    if (!reset || !sameHash(reset.code_hash, hashCode(code))) {
      return res.status(400).json({ error: 'That code is wrong or has expired. Check it, or ask for a new one.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const done = await withTransaction(async (db) => {
      const used = await db.query('DELETE FROM password_resets WHERE user_id = $1 AND code_hash = $2', [
        reset.user_id,
        reset.code_hash,
      ]);
      if (!used.rowCount) return false; // another request used the code first
      await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, reset.user_id]);
      return true;
    });
    if (!done) return res.status(400).json({ error: 'That code has already been used.' });
    res.json({ success: true });
  })
);

module.exports = router;
