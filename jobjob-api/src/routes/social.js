/**
 * Google and Apple sign-in, for candidates only.
 *
 * Employers and admins keep email + password: an employer account carries a
 * company and a listing allowance, so it is created deliberately, not by
 * whoever happens to tap a Google button.
 */
const express = require('express');
const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { verifyIdentityToken } = require('../utils/socialAuth');
const { asyncRoute } = require('../utils/validate');

const router = express.Router();

const PUBLIC_USER_COLS =
  'id, email, role, full_name, company_name, job_listing_cap, status, auth_provider, avatar_url, email_verified, created_at';

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '30d',
  });

const subColumn = (provider) => (provider === 'google' ? 'google_sub' : 'apple_sub');

/**
 * Resolves a verified social identity to a JOBJOB candidate account.
 * Three cases: known identity, known email, brand new.
 */
async function resolveAccount(identity, suppliedName) {
  const col = subColumn(identity.provider);

  // 1. We already know this provider identity.
  const bySub = await query(
    `SELECT ${PUBLIC_USER_COLS} FROM users WHERE ${col} = $1`,
    [identity.sub]
  );
  if (bySub.rows[0]) {
    const user = bySub.rows[0];
    if (user.status === 'suspended') {
      throw Object.assign(
        new Error('This account has been suspended. Contact support@jobjob.co.uk.'),
        { status: 403, code: 'SUSPENDED' }
      );
    }
    // Refresh the avatar if the provider sent a newer one.
    if (identity.picture && identity.picture !== user.avatar_url) {
      await query('UPDATE users SET avatar_url = $1 WHERE id = $2', [identity.picture, user.id]);
      user.avatar_url = identity.picture;
    }
    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    return { user, created: false };
  }

  // Apple only sends the email on the very first authorisation. Without an
  // email and without a known sub there is nothing we can safely match on.
  if (!identity.email) {
    throw Object.assign(
      new Error('That sign-in did not include an email address. Sign in with your email and password instead.'),
      { status: 400 }
    );
  }

  // 2. The email already belongs to someone.
  const byEmail = await query(
    `SELECT ${PUBLIC_USER_COLS} FROM users WHERE email = $1`,
    [identity.email]
  );
  if (byEmail.rows[0]) {
    const existing = byEmail.rows[0];

    if (existing.role !== 'candidate') {
      throw Object.assign(
        new Error(
          `${identity.email} is registered as an ${existing.role} account. ` +
          'Sign in with your email and password instead.'
        ),
        { status: 409, code: 'WRONG_ROLE' }
      );
    }
    if (existing.status === 'suspended') {
      throw Object.assign(
        new Error('This account has been suspended. Contact support@jobjob.co.uk.'),
        { status: 403, code: 'SUSPENDED' }
      );
    }

    // Link the provider to the existing candidate. Safe only because the
    // provider has verified the address for us.
    if (!identity.email_verified) {
      throw Object.assign(
        new Error('Your provider has not verified that email address, so it cannot be linked.'),
        { status: 409 }
      );
    }

    const linked = await query(
      `UPDATE users
          SET ${col} = $1,
              avatar_url = COALESCE($2, avatar_url),
              email_verified = TRUE,
              last_login_at = NOW()
        WHERE id = $3
      RETURNING ${PUBLIC_USER_COLS}`,
      [identity.sub, identity.picture, existing.id]
    );
    return { user: linked.rows[0], created: false, linked: true };
  }

  // 3. New candidate.
  const fullName =
    (suppliedName && String(suppliedName).trim()) ||
    identity.name ||
    identity.email.split('@')[0];

  const created = await query(
    `INSERT INTO users (email, role, full_name, auth_provider, ${col}, avatar_url, email_verified, last_login_at)
     VALUES ($1, 'candidate', $2, $3, $4, $5, $6, NOW())
     RETURNING ${PUBLIC_USER_COLS}`,
    [
      identity.email,
      String(fullName).slice(0, 150),
      identity.provider,
      identity.sub,
      identity.picture,
      identity.email_verified,
    ]
  );
  return { user: created.rows[0], created: true };
}

function handler(provider) {
  return asyncRoute(async (req, res) => {
    const { id_token, full_name } = req.body;

    if (!id_token) {
      return res.status(400).json({ error: 'An identity token is required.' });
    }

    let identity;
    try {
      identity = await verifyIdentityToken(provider, id_token);
    } catch (err) {
      if (err.cause) console.warn(`[social] ${provider} token rejected:`, err.cause);
      return res.status(err.status || 401).json({ error: err.message });
    }

    try {
      const { user, created, linked } = await resolveAccount(identity, full_name);
      return res.status(created ? 201 : 200).json({
        token: signToken(user),
        user,
        created: Boolean(created),
        linked: Boolean(linked),
      });
    } catch (err) {
      if (err.status) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      throw err;
    }
  });
}

// POST /api/auth/google   { id_token, full_name? }
router.post('/google', handler('google'));

// POST /api/auth/apple    { id_token, full_name? }
// Apple sends the name only on first authorisation, so the client forwards it.
router.post('/apple', handler('apple'));

/** Tells the app which social buttons to show. */
router.get('/providers', (_req, res) => {
  res.json({
    google: Boolean((process.env.GOOGLE_CLIENT_IDS || '').trim()),
    apple: Boolean((process.env.APPLE_CLIENT_IDS || '').trim()),
  });
});

module.exports = router;
