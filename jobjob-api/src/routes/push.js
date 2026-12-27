const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute } = require('../utils/validate');

const router = express.Router();

const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/;
const readToken = (req) => (TOKEN_RE.test(req.body.token) ? req.body.token : null);

// POST /api/push-tokens — { token }. This phone now belongs to the signed-in user.
router.post(
  '/',
  authenticate(['candidate', 'employer']),
  asyncRoute(async (req, res) => {
    const token = readToken(req);
    if (!token) return res.status(400).json({ error: 'Invalid device token.' });
    await query(
      `INSERT INTO push_tokens (token, user_id) VALUES ($1, $2)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, updated_at = now()`,
      [token, req.user.id]
    );
    res.json({ success: true });
  })
);

// DELETE /api/push-tokens — { token }. No sign-in needed, so a phone whose
// session has expired can still stop its notifications. Only that phone knows
// its token.
router.delete(
  '/',
  asyncRoute(async (req, res) => {
    const token = readToken(req);
    if (token) await query('DELETE FROM push_tokens WHERE token = $1', [token]);
    res.json({ success: true });
  })
);

module.exports = router;
