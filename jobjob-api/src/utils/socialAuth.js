/**
 * Verifies Google and Apple identity tokens.
 *
 * Both providers issue standard OIDC ID tokens, so one code path handles
 * both: fetch the provider's public keys, check the signature, the issuer,
 * the audience (our own client IDs) and the expiry.
 *
 * Never trust any claim in these tokens without verifying the signature —
 * an ID token is just base64 until it is checked.
 */
const { createRemoteJWKSet, jwtVerify } = require('jose');

const splitIds = (v) =>
  String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const PROVIDERS = {
  google: {
    label: 'Google',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
    envVar: 'GOOGLE_CLIENT_IDS',
  },
  apple: {
    label: 'Apple',
    issuers: ['https://appleid.apple.com'],
    jwksUrl: 'https://appleid.apple.com/auth/keys',
    envVar: 'APPLE_CLIENT_IDS',
  },
};

/**
 * Tests point the verifier at a local key server. Refused in production so a
 * stray environment variable can never weaken real token checking.
 */
function providerConfig(name) {
  const base = PROVIDERS[name];
  if (!base) throw Object.assign(new Error('Unknown sign-in provider.'), { status: 400 });

  const testJwks = process.env.SOCIAL_AUTH_TEST_JWKS_URL;
  if (testJwks) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SOCIAL_AUTH_TEST_JWKS_URL must never be set in production.');
    }
    return {
      label: base.label,
      issuers: [process.env.SOCIAL_AUTH_TEST_ISSUER || 'https://test.local'],
      jwksUrl: testJwks,
      audiences: splitIds(process.env[base.envVar]),
    };
  }

  return {
    label: base.label,
    issuers: base.issuers,
    jwksUrl: base.jwksUrl,
    audiences: splitIds(process.env[base.envVar]),
  };
}

// One JWKS cache per URL — jose handles key rotation and caching internally.
const jwksCache = new Map();
function keySet(url) {
  if (!jwksCache.has(url)) {
    jwksCache.set(url, createRemoteJWKSet(new URL(url), { cacheMaxAge: 10 * 60 * 1000 }));
  }
  return jwksCache.get(url);
}

/**
 * @param {'google'|'apple'} provider
 * @param {string} idToken
 * @returns {Promise<{sub,email,email_verified,name,picture,provider}>}
 */
async function verifyIdentityToken(provider, idToken) {
  const cfg = providerConfig(provider);

  if (!cfg.audiences.length) {
    throw Object.assign(
      new Error(`${cfg.label} sign-in is not configured on this server.`),
      { status: 503 }
    );
  }
  if (typeof idToken !== 'string' || idToken.split('.').length !== 3) {
    throw Object.assign(new Error('That sign-in token is malformed.'), { status: 400 });
  }

  let payload;
  try {
    const result = await jwtVerify(idToken, keySet(cfg.jwksUrl), {
      issuer: cfg.issuers,
      audience: cfg.audiences,
      clockTolerance: 30,
    });
    payload = result.payload;
  } catch (err) {
    throw Object.assign(
      new Error(`Could not verify your ${cfg.label} sign-in. Please try again.`),
      { status: 401, cause: err.message }
    );
  }

  if (!payload.sub) {
    throw Object.assign(new Error('Sign-in token is missing its subject.'), { status: 401 });
  }

  // Apple sends email_verified as the string "true"; Google sends a boolean.
  var verified = payload.email_verified;
  if (typeof verified === 'string') verified = verified === 'true';

  return {
    provider,
    sub: String(payload.sub),
    email: payload.email ? String(payload.email).trim().toLowerCase() : null,
    email_verified: Boolean(verified),
    name: payload.name || null,
    picture: payload.picture || null,
    is_private_relay: Boolean(payload.is_private_email),
  };
}

module.exports = { verifyIdentityToken, PROVIDERS };
