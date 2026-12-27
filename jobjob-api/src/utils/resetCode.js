const crypto = require('crypto');

/** No 0/O, 1/I/L: these codes are read off a screen and typed by hand. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const RESET_HOURS = 24;
const MAX_ATTEMPTS = 5;

/** e.g. "K7QM-2XHD" */
function newCode() {
  const chars = Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

/** Ignores case, spaces and the dash, then hashes with the server's secret. */
function hashCode(code) {
  const clean = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(clean).digest('hex');
}

const sameHash = (a, b) =>
  a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

module.exports = { newCode, hashCode, sameHash, RESET_HOURS, MAX_ATTEMPTS };
