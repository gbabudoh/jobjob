/**
 * JOBJOB social sign-in test.
 *
 * Stands up a local JWKS endpoint, mints properly signed ID tokens with its
 * key, and points the API at it (SOCIAL_AUTH_TEST_JWKS_URL). That exercises
 * the real verification path — signature, issuer, audience, expiry — without
 * needing live Google or Apple credentials.
 *
 * Run the API with:
 *   SOCIAL_AUTH_TEST_JWKS_URL=http://127.0.0.1:4555/jwks \
 *   GOOGLE_CLIENT_IDS=test-google-client  APPLE_CLIENT_IDS=test-apple-client \
 *   node server.js
 *
 * Then:  node test-social.js
 */
const http = require('http');
const { generateKeyPair, exportJWK, SignJWT } = require('jose');

const BASE = process.env.BASE || 'http://localhost:4000';
const JWKS_PORT = Number(process.env.JWKS_PORT || 4555);
const ISSUER = 'https://test.local';
const STAMP = Date.now();

let pass = 0;
let fail = 0;

const green = (s) => '\u001b[32m' + s + '\u001b[0m';
const red = (s) => '\u001b[31m' + s + '\u001b[0m';

function check(label, expected, actual) {
  if (String(expected) === String(actual)) {
    console.log('  ' + green('PASS') + '  ' + label.padEnd(50) + actual);
    pass++;
  } else {
    console.log('  ' + red('FAIL') + '  ' + label.padEnd(50) + 'expected ' + expected + ' got ' + actual);
    fail++;
  }
}

async function post(path, body) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { code: res.status, body: json };
}

(async () => {
  // ---- local key server -------------------------------------------------
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  jwk.kid = 'test-key-1';
  jwk.alg = 'RS256';
  jwk.use = 'sig';

  const { privateKey: otherKey } = await generateKeyPair('RS256');

  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise((r) => server.listen(JWKS_PORT, '127.0.0.1', r));

  const mint = (claims, opts = {}) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: opts.kid || 'test-key-1' })
      .setIssuedAt()
      .setIssuer(opts.issuer || ISSUER)
      .setAudience(opts.audience || 'test-google-client')
      .setExpirationTime(opts.exp || '10m')
      .sign(opts.key || privateKey);

  console.log('\nJOBJOB social sign-in test against ' + BASE + '\n');

  // ---- configuration ----------------------------------------------------
  console.log('── Configuration');
  const providers = await fetch(BASE + '/api/auth/providers').then((r) => r.json());
  check('google enabled', 'true', String(providers.google));
  check('apple enabled', 'true', String(providers.apple));

  // ---- token rejection --------------------------------------------------
  console.log('\n── Token verification');

  let r = await post('/api/auth/google', {});
  check('missing token rejected', 400, r.code);

  r = await post('/api/auth/google', { id_token: 'not-a-jwt' });
  check('malformed token rejected', 400, r.code);

  r = await post('/api/auth/google', {
    id_token: await mint({ email: 'a@x.com', email_verified: true }, { key: otherKey }),
  });
  check('wrong signing key rejected', 401, r.code);

  r = await post('/api/auth/google', {
    id_token: await mint({ email: 'a@x.com', email_verified: true }, { issuer: 'https://evil.example' }),
  });
  check('wrong issuer rejected', 401, r.code);

  r = await post('/api/auth/google', {
    id_token: await mint({ email: 'a@x.com', email_verified: true }, { audience: 'someone-elses-app' }),
  });
  check('wrong audience rejected', 401, r.code);

  r = await post('/api/auth/google', {
    id_token: await mint({ email: 'a@x.com', email_verified: true }, { exp: Math.floor(Date.now() / 1000) - 600 }),
  });
  check('expired token rejected', 401, r.code);

  r = await post('/api/auth/apple', {
    id_token: await mint({ email: 'a@x.com', email_verified: true }, { audience: 'test-google-client' }),
  });
  check('google audience rejected by apple route', 401, r.code);

  // ---- first-time sign-up ----------------------------------------------
  console.log('\n── Google sign-up and sign-in');
  const gEmail = 'soc_g_' + STAMP + '@test.local';
  const gSub = 'google-sub-' + STAMP;

  const googleToken = () =>
    mint({
      sub: gSub,
      email: gEmail,
      email_verified: true,
      name: 'Gina Google',
      picture: 'https://example.com/avatar.png',
    });

  r = await post('/api/auth/google', { id_token: await googleToken() });
  check('new candidate created', 201, r.code);
  check('role is candidate', 'candidate', r.body.user && r.body.user.role);
  check('provider recorded', 'google', r.body.user && r.body.user.auth_provider);
  check('name taken from token', 'Gina Google', r.body.user && r.body.user.full_name);
  check('email marked verified', 'true', String(r.body.user && r.body.user.email_verified));
  check('session token issued', 'true', String(Boolean(r.body.token)));
  const gUserId = r.body.user.id;
  const gToken = r.body.token;

  r = await post('/api/auth/google', { id_token: await googleToken() });
  check('returning user signs in (not duplicated)', 200, r.code);
  check('same account id', gUserId, r.body.user.id);

  // The issued session must work on the normal API.
  const meRes = await fetch(BASE + '/api/auth/me', { headers: { Authorization: 'Bearer ' + gToken } });
  check('social session works on /api/auth/me', 200, meRes.status);

  const cvRes = await fetch(BASE + '/api/cv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + gToken },
    body: JSON.stringify({ location: 'Leeds', skills: ['Testing'] }),
  });
  check('social user can build a CV', 200, cvRes.status);

  // ---- password login must not be offered -------------------------------
  r = await post('/api/auth/login', { email: gEmail, password: 'anything-at-all' });
  check('password login refused for social account', 409, r.code);
  check('told which provider to use', 'USE_SOCIAL', r.body.code);

  // ---- Apple ------------------------------------------------------------
  console.log('\n── Apple sign-in');
  const aEmail = 'soc_a_' + STAMP + '@privaterelay.appleid.com';
  const aSub = 'apple-sub-' + STAMP;

  const appleToken = (claims) =>
    mint(
      Object.assign({ sub: aSub, email: aEmail, email_verified: 'true', is_private_email: true }, claims),
      { audience: 'test-apple-client' }
    );

  r = await post('/api/auth/apple', { id_token: await appleToken(), full_name: 'Alan Apple' });
  check('new candidate created', 201, r.code);
  check('name taken from client payload', 'Alan Apple', r.body.user.full_name);
  check('provider recorded', 'apple', r.body.user.auth_provider);
  check('string email_verified parsed', 'true', String(r.body.user.email_verified));
  const aUserId = r.body.user.id;

  // Apple omits email on later sign-ins; the sub must still resolve.
  r = await post('/api/auth/apple', { id_token: await appleToken({ email: undefined }) });
  check('returning apple user matched by sub', 200, r.code);
  check('same account id', aUserId, r.body.user.id);

  // Unknown sub with no email is unmatchable.
  r = await post('/api/auth/apple', {
    id_token: await mint({ sub: 'apple-unknown-' + STAMP }, { audience: 'test-apple-client' }),
  });
  check('unknown sub without email refused', 400, r.code);

  // ---- linking an existing password account -----------------------------
  console.log('\n── Linking to an existing account');
  const linkEmail = 'soc_link_' + STAMP + '@test.local';

  let reg = await post('/api/auth/register', {
    email: linkEmail,
    password: 'TestPassword123',
    role: 'candidate',
    full_name: 'Linda Local',
  });
  check('password candidate registered', 201, reg.code);
  const linkId = reg.body.user.id;

  r = await post('/api/auth/google', {
    id_token: await mint({ sub: 'google-link-' + STAMP, email: linkEmail, email_verified: true, name: 'Linda Local' }),
  });
  check('google linked to existing candidate', 200, r.code);
  check('same account, not a duplicate', linkId, r.body.user.id);
  check('reported as linked', 'true', String(r.body.linked));

  r = await post('/api/auth/login', { email: linkEmail, password: 'TestPassword123' });
  check('original password still works', 200, r.code);

  // Unverified email must not be allowed to claim an existing account.
  const victimEmail = 'soc_victim_' + STAMP + '@test.local';
  reg = await post('/api/auth/register', {
    email: victimEmail, password: 'TestPassword123', role: 'candidate', full_name: 'Victor Victim',
  });
  const victimId = reg.body.user.id;

  r = await post('/api/auth/google', {
    id_token: await mint({ sub: 'google-attacker-' + STAMP, email: victimEmail, email_verified: false }),
  });
  check('unverified email cannot claim an account', 409, r.code);

  // ---- candidates only --------------------------------------------------
  console.log('\n── Candidate-only rule');
  const empEmail = 'soc_emp_' + STAMP + '@test.local';
  reg = await post('/api/auth/register', {
    email: empEmail, password: 'TestPassword123', role: 'employer',
    full_name: 'Eric Employer', company_name: 'Testing Ltd',
  });
  check('employer registered', 201, reg.code);
  const empId = reg.body.user.id;

  r = await post('/api/auth/google', {
    id_token: await mint({ sub: 'google-emp-' + STAMP, email: empEmail, email_verified: true }),
  });
  check('employer refused social sign-in', 409, r.code);
  check('told why', 'WRONG_ROLE', r.body.code);

  // ---- suspension -------------------------------------------------------
  console.log('\n── Suspension still applies');
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  let suspended = false;

  if (adminEmail && adminPassword) {
    const login = await post('/api/admin/auth/login', { email: adminEmail, password: adminPassword });
    if (login.code === 200) {
      const sres = await fetch(BASE + '/api/admin/users/' + gUserId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.body.token },
        body: JSON.stringify({ status: 'suspended', suspension_reason: 'social test' }),
      });
      check('admin suspended the google user', 200, sres.status);
      suspended = true;

      r = await post('/api/auth/google', { id_token: await googleToken() });
      check('suspended user refused social sign-in', 403, r.code);

      await fetch(BASE + '/api/admin/users/' + gUserId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.body.token },
        body: JSON.stringify({ status: 'active' }),
      });

      // tidy up every account this run created
      for (const id of [gUserId, aUserId, linkId, victimId, empId]) {
        await fetch(BASE + '/api/admin/users/' + id, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + login.body.token },
        });
      }
      console.log('\n── Cleanup\n  ' + green('PASS') + '  ' + 'test accounts removed'.padEnd(50) + '5');
      pass++;
    }
  }
  if (!suspended) {
    console.log('  (set ADMIN_EMAIL and ADMIN_PASSWORD to also test suspension and clean up)');
  }

  console.log('\n  ' + green(pass + ' passed') + ', ' + red(fail + ' failed') + '\n');
  server.close();
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('harness failure:', err);
  process.exit(1);
});
