const jwt = require('jsonwebtoken');
const { query } = require('../db');

/** Reads and verifies the Bearer token. Returns the payload or null. */
function decode(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * Verifies the token, confirms the account still exists and is not suspended,
 * and (optionally) restricts to a set of roles.
 *   authenticate()               -> any signed-in user
 *   authenticate(['candidate'])  -> candidates only
 */
const authenticate = (roles = []) => async (req, res, next) => {
  const payload = decode(req);
  if (!payload) return res.status(401).json({ error: 'Sign in to continue.' });

  if (roles.length && !roles.includes(payload.role)) {
    return res.status(403).json({ error: 'Your account type cannot do that.' });
  }

  try {
    const { rows } = await query(
      'SELECT id, role, status, email FROM users WHERE id = $1',
      [payload.id]
    );
    const user = rows[0];
    if (!user) return res.status(401).json({ error: 'This account no longer exists.' });
    if (user.status === 'suspended') {
      return res.status(403).json({
        error: 'This account has been suspended. Contact support@jobjob.co.uk.',
        code: 'SUSPENDED',
      });
    }

    req.user = { id: user.id, role: user.role, email: user.email };
    return next();
  } catch (err) {
    return next(err);
  }
};

/** Admin back office: a signed-in, active user whose role is 'admin'. */
const requireAdmin = authenticate(['admin']);

/**
 * Who to count a request against. People sharing an office or mobile network
 * share an IP address, so a signed-in user gets an allowance of their own.
 */
const rateLimitKey = (req) => {
  const payload = decode(req);
  return payload ? `user:${payload.id}` : req.ip;
};

module.exports = { authenticate, requireAdmin, rateLimitKey };
