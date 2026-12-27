const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cache = require('../utils/cache');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { check, asyncRoute } = require('../utils/validate');

const router = express.Router();

const PUBLIC_USER_COLS =
  'id, email, role, full_name, company_name, job_listing_cap, status, auth_provider, avatar_url, created_at';

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '30d',
  });

// POST /api/auth/register
router.post(
  '/register',
  asyncRoute(async (req, res) => {
    const { email, password, role, full_name, company_name } = req.body;

    const { errors, values } = check({
      email: { value: email, required: true, type: 'email' },
      full_name: { value: full_name, required: true, max: 150 },
      company_name: { value: company_name, max: 150 },
    });

    if (typeof password !== 'string' || password.length < 8) {
      errors.push('password must be at least 8 characters');
    }
    if (!['candidate', 'employer'].includes(role)) {
      errors.push("role must be 'candidate' or 'employer'");
    }
    if (role === 'employer' && !values.company_name) {
      errors.push('company_name is required for employers');
    }
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });

    try {
      const hash = await bcrypt.hash(password, 12);
      const { rows } = await query(
        `INSERT INTO users (email, password_hash, role, full_name, company_name)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${PUBLIC_USER_COLS}`,
        [values.email, hash, role, values.full_name, values.company_name]
      );
      const user = rows[0];
      return res.status(201).json({ token: signToken(user), user });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'That email is already registered.' });
      }
      throw err;
    }
  })
);

// POST /api/auth/login
router.post(
  '/login',
  asyncRoute(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const { rows } = await query(
      `SELECT ${PUBLIC_USER_COLS}, password_hash FROM users WHERE email = $1`,
      [String(email).trim().toLowerCase()]
    );
    const user = rows[0];

    // Social accounts have no password: point them at the right button
    // rather than failing with a misleading "wrong password".
    if (user && !user.password_hash) {
      return res.status(409).json({
        error: `This account signs in with ${user.auth_provider === 'apple' ? 'Apple' : 'Google'}. Use that button instead.`,
        code: 'USE_SOCIAL',
        provider: user.auth_provider,
      });
    }

    const ok = user && (await bcrypt.compare(password, user.password_hash));
    if (!ok) return res.status(401).json({ error: 'Invalid email or password.' });

    if (user.status === 'suspended') {
      return res.status(403).json({
        error: 'This account has been suspended. Contact support@jobjob.co.uk.',
        code: 'SUSPENDED',
      });
    }

    query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]).catch(() => {});

    delete user.password_hash;
    return res.json({ token: signToken(user), user });
  })
);

// GET /api/auth/me  — refresh the cached user object on app boot
router.get(
  '/me',
  authenticate(),
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Account no longer exists.' });
    return res.json({ user: rows[0] });
  })
);

// DELETE /api/auth/account — full GDPR wipe via ON DELETE CASCADE
router.delete(
  '/account',
  authenticate(),
  asyncRoute(async (req, res) => {
    await query('DELETE FROM users WHERE id = $1', [req.user.id]);
    cache.clear(); // an employer's roles go with them
    return res.json({ success: true });
  })
);

module.exports = router;
