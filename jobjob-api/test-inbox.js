/**
 * Inbox, password reset codes and hidden contact details.
 * Usage: BASE=http://localhost:4000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node test-inbox.js
 * Registers throwaway accounts and deletes them at the end. Without the admin
 * variables the reset-code checks are skipped. Resets are limited to 10 calls
 * per 15 minutes, so leave a gap between runs.
 */
const BASE = process.env.BASE || 'http://localhost:4000';
let pass = 0;
let fail = 0;
const ok = (label, cond, extra) => {
  cond ? pass++ : fail++;
  console.log(cond ? '  PASS ' : '  FAIL ', label, cond || extra === undefined ? '' : JSON.stringify(extra));
};
const call = async (method, path, token, body) => {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

(async () => {
  const stamp = Date.now();
  const password = 'TestPassword123';
  const accounts = [];
  const register = async (name, role) => {
    const email = `${name}_${stamp}@test.local`;
    const r = await call('POST', '/auth/register', null, { email, password, role, full_name: name, company_name: `${name} Ltd` });
    if (r.status !== 201) throw new Error(`register ${name}: ${JSON.stringify(r.body)}`);
    accounts.push(r.body.token);
    return { email, token: r.body.token };
  };

  try {
    const boss = await register('boss', 'employer');
    const rival = await register('rival', 'employer');
    const cand = await register('cand', 'candidate');
    const other = await register('other', 'candidate');
    const job = (
      await call('POST', '/jobs', boss.token, {
        title: `Inbox Role ${stamp}`, description: 'd', location: 'Leeds', contact_email: boss.email, contact_phone: '0113 496 0000',
      })
    ).body;
    await call('POST', '/cv', cand.token, { location: 'Leeds' });
    const app = (await call('POST', `/jobs/${job.id}/apply`, cand.token)).body.application;
    const thread = `/messages/${app.id}`;

    console.log('\nContact details');
    const listed = async (t) => (await call('GET', `/jobs?search=${encodeURIComponent(job.title)}`, t)).body[0];
    for (const [where, get] of [['list', listed], ['detail', async (t) => (await call('GET', `/jobs/${job.id}`, t)).body]]) {
      const anon = await get(null);
      ok(`${where}: hidden when signed out`, anon.title && !('contact_email' in anon) && !('contact_phone' in anon), anon);
      ok(`${where}: hidden from a bad token`, !('contact_email' in (await get('nonsense'))));
      ok(`${where}: shown when signed in`, (await get(cand.token)).contact_email === boss.email);
    }

    console.log('\nInbox');
    ok('sign-in required', (await call('GET', '/messages')).status === 401);
    ok('starts empty', (await call('GET', '/messages', boss.token)).body.length === 0);
    const badges = async (t) => (await call('GET', '/messages/badges', t)).body;
    ok('new applicant is counted', (await badges(boss.token)).new_applicants === 1);
    ok('blank message rejected', (await call('POST', thread, cand.token, { body: '  ' })).status === 400);
    ok('over-long message rejected', (await call('POST', thread, cand.token, { body: 'x'.repeat(4001) })).status === 400);
    ok('candidate sends', (await call('POST', thread, cand.token, { body: ' Hello <b>there</b> ' })).status === 201);
    ok('employer sees 1 unread', (await badges(boss.token)).unread === 1);
    ok('sender sees 0 unread', (await badges(cand.token)).unread === 0);
    const list = (await call('GET', '/messages', boss.token)).body;
    ok('employer list names the candidate', list.length === 1 && list[0].with_name === 'cand' && list[0].unread === 1, list);
    for (const [who, t] of [['other candidate', other.token], ['other employer', rival.token]]) {
      ok(`${who} cannot read`, (await call('GET', thread, t)).status === 404);
      ok(`${who} cannot write`, (await call('POST', thread, t, { body: 'hi' })).status === 404);
      ok(`${who} sees nothing listed`, (await call('GET', '/messages', t)).body.length === 0);
    }
    ok('outsiders did not mark it read', (await badges(boss.token)).unread === 1);
    const read = (await call('GET', thread, boss.token)).body;
    ok('employer reads it', read.messages[0].body === 'Hello <b>there</b>' && read.messages[0].mine === false, read);
    ok('reading clears unread', (await badges(boss.token)).unread === 0);
    await call('POST', thread, boss.token, { body: 'Hi, can you start Monday?' });
    const reply = (await call('GET', thread, cand.token)).body;
    ok('candidate gets the reply, newest first', reply.messages[0].body.startsWith('Hi,') && reply.with_name === 'boss Ltd', reply);
    ok('malformed id is a 404', (await call('GET', '/messages/abc', cand.token)).status === 404);

    console.log('\nPassword reset');
    const known = await call('POST', '/auth/forgot-password', null, { email: cand.email });
    const unknown = await call('POST', '/auth/forgot-password', null, { email: `nobody_${stamp}@test.local` });
    ok('reply does not reveal accounts', known.status === 200 && JSON.stringify(known) === JSON.stringify(unknown));
    const reset = (code, pw = 'NewPassword456') => call('POST', '/auth/reset-password', null, { email: cand.email, code, password: pw });
    ok('no code issued, no reset', (await reset('AAAA-AAAA')).status === 400);
    ok('candidates cannot see requests', (await call('GET', '/admin/password-resets', cand.token)).status === 403);

    const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
    if (!ADMIN_EMAIL) {
      console.log('  SKIP  reset codes: set ADMIN_EMAIL and ADMIN_PASSWORD');
    } else {
      const admin = (await call('POST', '/admin/auth/login', null, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD })).body.token;
      const row = (await call('GET', '/admin/password-resets', admin)).body.find((r) => r.email === cand.email);
      ok('admin sees the request', row?.state === 'waiting' && !('code_hash' in row), row);
      const issue = async () => (await call('POST', `/admin/password-resets/${row.id}/code`, admin)).body.code;
      const first = await issue();
      const code = await issue();
      ok('a new code replaces the old one', (await reset(first)).status === 400);
      ok('short password rejected', (await reset(code, 'short')).status === 400);
      ok('code accepted in lower case without the dash', (await reset(code.toLowerCase().replace('-', ''))).status === 200);
      ok('code works once', (await reset(code)).status === 400);
      const login = (pw) => call('POST', '/auth/login', null, { email: cand.email, password: pw });
      ok('old password stops working', (await login(password)).status === 401);
      ok('new password works', (await login('NewPassword456')).status === 200);
    }
  } catch (err) {
    ok('ran to the end', false, err.message);
  } finally {
    for (const t of accounts) await call('DELETE', '/auth/account', t);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
