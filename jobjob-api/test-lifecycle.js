/**
 * Listing lifecycle: the 5-role cap, 30-day expiry and repost.
 * Expiry is forced by writing expires_at directly, so no waiting.
 * Usage: BASE=http://localhost:4000 node test-lifecycle.js
 */
require('dotenv').config();
const { query } = require('./src/db');
const http = require('http');

if (!process.env.BASE) {
  console.error('Set BASE to the API to test. It must use the same database as DATABASE_URL.');
  process.exit(1);
}
const { hostname, port } = new URL(process.env.BASE);
const API = { host: hostname, port };
let pass = 0, fail = 0;
const ok = (label, cond, extra = '') => {
  console.log('  ' + (cond ? '\u001b[32mPASS\u001b[0m' : '\u001b[31mFAIL\u001b[0m') + '  ' + label + (extra ? '  (' + extra + ')' : ''));
  cond ? pass++ : fail++;
};

const req = (path, method = 'GET', body = null, token = null) =>
  new Promise((resolve) => {
    const payload = body ? JSON.stringify(body) : '';
    const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = http.request({ ...API, path, method, headers }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(d); } catch { j = d; }
        resolve({ status: res.statusCode, body: j });
      });
    });
    r.end(payload);
  });

(async () => {
  const stamp = Date.now();
  const email = `lifecycle+${stamp}@jobjob.test`;
  const password = 'Lifecycle-5521!';

  console.log('\n=== JOBJOB listing lifecycle & credits ===\n');

  const reg = await req('/api/auth/register', 'POST', {
    email, password, full_name: 'Lifecycle Test', role: 'employer', company_name: 'Lifecycle Ltd',
  });
  ok('employer registered', reg.status === 201, 'status ' + reg.status);
  const token = reg.body.token;

  ok('new employer gets 2 free listings', reg.body.user.job_listing_cap === 2,
     'cap=' + reg.body.user.job_listing_cap);

  const post = (n) => req('/api/jobs', 'POST', {
    title: `Lifecycle Role ${n} ${stamp}`,
    description: 'Automated lifecycle check.',
    location: 'Manchester, UK',
    contact_email: 'hiring@lifecycle.test',
  }, token);

  // --- 2 free lifetime listings, then payment ---
  const ids = [];
  for (let i = 1; i <= 2; i++) {
    const r = await post(i);
    if (r.status === 201) ids.push(r.body.id);
    if (i === 1) {
      const days = Math.round((new Date(r.body.expires_at) - new Date(r.body.created_at)) / 86400000);
      ok('new listing expires 30 days out', days === 30, days + ' days');
    }
  }
  ok('both free listings published', ids.length === 2, ids.length + ' created');

  const third = await post(3);
  ok('3rd listing requires payment', third.status === 402, 'status ' + third.status);
  ok('refusal carries PAYMENT_REQUIRED', third.body.code === 'PAYMENT_REQUIRED', third.body.code);
  ok('refusal quotes the price', third.body.price_gbp === 4.99, '£' + third.body.price_gbp);
  ok('refusal names the free allowance', /your 2 free listings/.test(third.body.error || ''),
     third.body.error);

  // --- expiry ---
  const victim = ids[0];
  const feedBefore = await req('/api/jobs?limit=100');
  const inFeed = (id, feed) => feed.body.some((j) => j.id === id);
  ok('a live role appears in the candidate feed', inFeed(victim, feedBefore));

  await query('UPDATE jobs SET expires_at = now() - INTERVAL \'1 day\' WHERE id = $1', [victim]);
  await new Promise((r) => setTimeout(r, 10500)); // the feed is remembered for 10 seconds

  const feedAfter = await req('/api/jobs?limit=100');
  ok('an expired role leaves the feed', !inFeed(victim, feedAfter));

  const detail = await req(`/api/jobs/${victim}`);
  ok('its detail page still resolves for a direct link', detail.status === 200, 'status ' + detail.status);

  // --- the employer's own view ---
  const mine = await req('/api/employer/jobs', 'GET', null, token);
  ok('employer sees it marked expired',
     mine.body.jobs.find((j) => j.id === victim)?.lifecycle === 'expired');
  ok('API reports the listing duration', mine.body.listing_days === 30, 'days=' + mine.body.listing_days);
  ok('free allowance is lifetime, not freed by expiry', mine.body.free_remaining === 0,
     'free_remaining=' + mine.body.free_remaining);
  ok('both free listings are recorded as used', mine.body.free_listings_used === 2,
     'used=' + mine.body.free_listings_used);
  ok('price is reported to the app', mine.body.listing_price_gbp === 4.99,
     '£' + mine.body.listing_price_gbp);

  // --- applying to an expired role ---
  const cEmail = `lifecand+${stamp}@jobjob.test`;
  const cReg = await req('/api/auth/register', 'POST', {
    email: cEmail, password, full_name: 'Lifecycle Candidate', role: 'candidate',
  });
  const cToken = cReg.body.token;
  const cv = await req('/api/cv', 'POST', {
    phone: '0121 000 0000',
    location: 'Manchester',
    summary: 'Checking expiry.',
    experience: [{ title: 'Tester', company: 'Lifecycle Ltd', dates: '2024', detail: 'Checks.' }],
    education: [{ qualification: 'BSc', institution: 'Somewhere', dates: '2020' }],
    skills: ['Testing'],
  }, cToken);
  ok('candidate CV created', cv.status === 201 || cv.status === 200, 'status ' + cv.status);

  const applyExpired = await req(`/api/jobs/${victim}/apply`, 'POST', {}, cToken);
  ok('candidates cannot apply to an expired role', applyExpired.status === 404,
     'status ' + applyExpired.status);

  const applyLive = await req(`/api/jobs/${ids[1]}/apply`, 'POST', {}, cToken);
  ok('candidates can still apply to a live role', applyLive.status === 201,
     'status ' + applyLive.status);

  // --- reposting with no allowance left must be paid for ---
  const brokeRepost = await req(`/api/employer/jobs/${victim}/repost`, 'POST', {}, token);
  ok('repost with no allowance requires payment', brokeRepost.status === 402,
     'status ' + brokeRepost.status);
  ok('repost refusal carries PAYMENT_REQUIRED', brokeRepost.body.code === 'PAYMENT_REQUIRED',
     brokeRepost.body.code);

  const stillGone = await req('/api/jobs?limit=100');
  ok('a refused repost does not resurrect the role', !inFeed(victim, stillGone));

  // --- grant a paid credit and repost for real ---
  await query('UPDATE users SET paid_listing_credits = 1 WHERE id = $1', [reg.body.user.id]);

  const repost = await req(`/api/employer/jobs/${victim}/repost`, 'POST', {}, token);
  ok('repost succeeds on a paid credit', repost.status === 200, 'status ' + repost.status);
  const reDays = Math.round((new Date(repost.body.expires_at) - Date.now()) / 86400000);
  ok('repost grants another 30 days', reDays === 30 || reDays === 29, reDays + ' days');

  const spent = await req('/api/employer/jobs', 'GET', null, token);
  ok('repost consumed the paid credit', spent.body.paid_listing_credits === 0,
     'credits=' + spent.body.paid_listing_credits);

  const feedRepost = await req('/api/jobs?limit=100');
  ok('reposted role returns to the feed', inFeed(victim, feedRepost));
  ok('reposted role sits at the top of the feed', feedRepost.body[0].id === victim,
     'top=' + feedRepost.body[0].title);

  // --- re-opening inside the paid run is free ---
  await req(`/api/employer/jobs/${victim}/status`, 'PATCH', { status: 'closed' }, token);
  const reopen = await req(`/api/employer/jobs/${victim}/status`, 'PATCH', { status: 'active' }, token);
  ok('re-opening inside the 30 days is free', reopen.status === 200, 'status ' + reopen.status);
  const afterReopen = await req('/api/employer/jobs', 'GET', null, token);
  ok('re-opening charged nothing', afterReopen.body.paid_listing_credits === 0 &&
     afterReopen.body.free_listings_used === 2,
     `credits=${afterReopen.body.paid_listing_credits} used=${afterReopen.body.free_listings_used}`);

  // --- re-opening an expired run is refused, pointing at repost ---
  await query("UPDATE jobs SET expires_at = now() - INTERVAL '1 day', status = 'closed' WHERE id = $1",
    [ids[1]]);
  const reopenDead = await req(`/api/employer/jobs/${ids[1]}/status`, 'PATCH', { status: 'active' }, token);
  ok('re-opening an expired run is refused', reopenDead.status === 409, 'status ' + reopenDead.status);
  ok('refusal points at repost', reopenDead.body.code === 'EXPIRED_NEEDS_REPOST', reopenDead.body.code);

  // --- cleanup ---
  const emp = await req('/api/auth/login', 'POST', { email, password });
  await req('/api/auth/account', 'DELETE', null, emp.body.token);
  const cand = await req('/api/auth/login', 'POST', { email: cEmail, password });
  await req('/api/auth/account', 'DELETE', null, cand.body.token);

  const leftovers = await query(
    "SELECT COUNT(*)::int n FROM jobs WHERE title LIKE $1", [`Lifecycle Role%${stamp}`]
  );
  ok('test data cleaned up', leftovers.rows[0].n === 0, leftovers.rows[0].n + ' rows left');

  console.log(`\n  ${pass} passed, ${fail} failed`);
  console.log('\nRESULT: ' + (fail === 0 ? 'PASS' : 'FAIL') + '\n');
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
  console.error('harness failure:', e.message);
  process.exit(1);
});
