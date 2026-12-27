const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isEmail = (v) => typeof v === 'string' && EMAIL_RE.test(v.trim());

const str = (v, max) =>
  typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max
    ? v.trim()
    : null;

/** Collects missing/invalid fields so the client can show one clear message. */
function check(rules) {
  const errors = [];
  const values = {};
  for (const [field, rule] of Object.entries(rules)) {
    const { value, required = false, max = 255, type = 'string' } = rule;

    if (value === undefined || value === null || value === '') {
      if (required) errors.push(`${field} is required`);
      values[field] = null;
      continue;
    }
    if (type === 'email') {
      if (!isEmail(value)) errors.push(`${field} must be a valid email`);
      else values[field] = String(value).trim().toLowerCase();
      continue;
    }
    const cleaned = str(value, max);
    if (!cleaned) errors.push(`${field} must be 1-${max} characters`);
    values[field] = cleaned;
  }
  return { errors, values };
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

/** Wraps an async route so rejected promises hit the error handler. */
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { isEmail, isUuid, str, check, asyncRoute };
