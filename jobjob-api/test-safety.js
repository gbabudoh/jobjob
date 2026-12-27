/**
 * Report and block, and what a suspension hides.
 * Usage: BASE=http://localhost:4000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node test-safety.js
 * Registers throwaway accounts and deletes them at the end. Without the admin
 * variables the admin checks are skipped.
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
  let undoSuspension = null;
  const register = async (name, role) => {
    const email = `${name}_${stamp}@test.local`;
    const r = await call('POST', '/auth/register', null, { email, password, role, full_name: name, company_name: `${name} Ltd` });
    if (r.status !== 201) throw new Error(`register ${name}: ${JSON.stringify(r.body)}`);
    accounts.push(r.body.token);
    return { email, token: r.body.token, id: r.body.user.id };
  };

  try {
    const boss = await register('boss', 'employer');
    const rival = await register('rival', 'employer');
    const cand = await register('cand', 'candidate');
    const other = await register('other', 'candidate');
    const post = async (title) =>
      (await call('POST', '/jobs', boss.token, { title: `${title} ${stamp}`, description: 'd', remote: true, contact_email: boss.email })).body.id;
    const job = await post('Safety One');
    const second = await post('Safety Two');
    for (const c of [cand, other]) {
      await call('POST', '/cv', c.token, { location: 'Leeds', phone: '07700 900123', skills: [`skill${stamp}`], is_searchable: true });
    }
    const app = (await call('POST', `/jobs/${job}/apply`, cand.token)).body.application.id;
    const thread = (token) => call('GET', `/messages/${app}`, token);
    const say = (token, body) => call('POST', `/messages/${app}`, token, { body });
    const block = (token) => call('POST', '/blocks', token, { application_id: app });
    const unblock = (token, id) => call('DELETE', `/blocks/${id}`, token);
    const applicant = async () => (await call('GET', `/employer/applications/${app}`, boss.token)).body;
    const found = async () =>
      (await call('GET', `/employer/candidates?search=skill${stamp}`, boss.token)).body.some((c) => c.id === cand.id);
    const interview = () =>
      call('POST', `/employer/applications/${app}/interviews`, boss.token, {
        starts_at: new Date(Date.now() + 864e5).toISOString(), mode: 'phone',
      });

    console.log('\nBefore a block');
    ok('nobody is blocked', (await thread(cand.token)).body.blocked === null);
    ok('messages work', (await say(boss.token, 'Send me £50 to hold the job')).status === 201);
    ok('employer sees contact details', (await applicant()).candidate_email === cand.email);
    ok('candidate is found in search', await found());
    ok('interview invite sent', (await interview()).status === 200);
    const invited = (await thread(cand.token)).body.messages.find((m) => m.interview).interview.id;
    ok('invite to a second role', (await call('POST', `/employer/candidates/${cand.id}/invites`, boss.token, { job_id: second })).status === 201);
    ok('invite shows', (await call('GET', '/invites', cand.token)).body.length === 1);

    console.log('\nCandidate blocks the employer');
    ok('signed-out people cannot block', (await block(null)).status === 401);
    ok('someone outside the conversation cannot block', (await block(rival.token)).status === 404);
    ok('bad id is refused', (await call('POST', '/blocks', cand.token, { application_id: 'x' })).status === 404);
    ok('block works', (await block(cand.token)).status === 201);
    ok('blocking twice is harmless', (await block(cand.token)).status === 201);
    ok('blocker sees it as theirs to undo', (await thread(cand.token)).body.blocked === 'mine');
    ok('the other side sees it is closed', (await thread(boss.token)).body.blocked === 'theirs');
    ok('old messages stay readable', (await thread(cand.token)).body.messages.length > 0);
    ok('employer cannot message', (await say(boss.token, 'hello?')).status === 403);
    ok('candidate cannot message', (await say(cand.token, 'hello?')).status === 403);
    ok('invite disappears', (await call('GET', '/invites', cand.token)).body.length === 0);
    ok('gone from candidate search', !(await found()));
    ok('CV cannot be opened from search', (await call('GET', `/employer/candidates/${cand.id}`, boss.token)).status === 404);
    ok('cannot be invited', (await call('POST', `/employer/candidates/${cand.id}/invites`, boss.token, { job_id: second })).status === 404);
    const hidden = await applicant();
    ok('email and phone hidden on the application', hidden.candidate_email === null && hidden.phone === null && hidden.blocked === 'theirs', hidden);
    const box = (await call('GET', '/employer/submit-box', boss.token)).body.find((r) => r.application_id === app);
    ok('email and phone hidden in the applicants list', box.candidate_email === null && box.phone === null);
    const row = (await call('GET', `/employer/jobs/${job}/applications`, boss.token)).body[0];
    ok('email and phone hidden in the role list', row.candidate_email === null && row.cv.phone === null);
    ok('interview reply refused', (await call('POST', `/interviews/${invited}/reply`, cand.token, { answer: 'accepted' })).status === 403);
    const apply = await call('POST', `/jobs/${second}/apply`, cand.token);
    ok('applying says to unblock first', apply.status === 403 && /Unblock/.test(apply.body.error), apply);
    ok('new interview refused', (await interview()).status === 403);
    const move = (status) => call('PATCH', `/employer/applications/${app}/status`, boss.token, { status });
    ok('hire refused', (await move('hired')).status === 403);
    const before = (await thread(cand.token)).body.messages.length;
    ok('employer can still mark not selected', (await move('rejected')).status === 200);
    ok('shortlist refused', (await move('shortlisted')).status === 403);
    const after = (await thread(cand.token)).body;
    ok('status changed without a message', after.application_status === 'rejected' && after.messages.length === before);
    ok('listed under blocked', (await call('GET', '/blocks', cand.token)).body[0]?.name === 'boss Ltd');
    ok('not listed for the employer', (await call('GET', '/blocks', boss.token)).body.length === 0);

    console.log('\nUnblocking');
    await unblock(boss.token, cand.id);
    ok('the blocked person cannot lift it', (await say(boss.token, 'hi')).status === 403);
    ok('unblock works', (await unblock(cand.token, boss.id)).status === 200 && (await thread(cand.token)).body.blocked === null);
    ok('messages work again', (await say(cand.token, 'hello again')).status === 201);
    ok('contact details return', (await applicant()).candidate_email === cand.email);
    ok('invite returns', (await call('GET', '/invites', cand.token)).body.length === 1);
    await block(boss.token);
    ok('employer can block too', (await thread(cand.token)).body.blocked === 'theirs' && (await say(cand.token, 'x')).status === 403);
    const refused = await call('POST', `/jobs/${second}/apply`, cand.token);
    ok('candidate cannot apply, and is not told why', refused.status === 403 && !/block/i.test(refused.body.error), refused);
    ok('other candidates are unaffected', (await call('POST', `/jobs/${second}/apply`, other.token)).status === 201);
    await unblock(boss.token, cand.id);

    console.log('\nReports');
    const report = (token, body) => call('POST', '/reports', token, { application_id: app, ...body });
    ok('needs a reason', (await report(cand.token, {})).status === 400);
    ok('unknown reason refused', (await report(cand.token, { reason: 'x' })).status === 400);
    ok('"other" needs details', (await report(cand.token, { reason: 'other', note: '  ' })).status === 400);
    ok('long details refused', (await report(cand.token, { reason: 'scam', note: 'a'.repeat(1001) })).status === 400);
    ok('outsider cannot report', (await report(rival.token, { reason: 'scam' })).status === 404);
    ok('report sent', (await report(cand.token, { reason: 'scam', note: 'Asked for money' })).status === 201);
    ok('second report waits for the first', (await report(cand.token, { reason: 'abuse' })).status === 409);
    ok('they can report back', (await report(boss.token, { reason: 'spam' })).status === 201);
    ok('users cannot read reports', (await call('GET', '/admin/reports', boss.token)).status === 403);

    console.log('\nReporting a job');
    const reportJob = (token, body) => call('POST', '/reports', token, { job_id: second, ...body });
    ok('signed-out people cannot report', (await reportJob(null, { reason: 'fake' })).status === 401);
    ok('employer cannot report their own job', (await reportJob(boss.token, { reason: 'fake' })).status === 404);
    ok('bad job id refused', (await reportJob(other.token, { reason: 'fake', job_id: 'x' })).status === 404);
    const fresh = await register('fresh', 'candidate');
    ok('works without applying', (await reportJob(fresh.token, { reason: 'fake', note: 'No such company' })).status === 201);
    ok('once until it is handled', (await reportJob(fresh.token, { reason: 'scam' })).status === 409);

    if (!process.env.ADMIN_EMAIL) {
      console.log('  (admin checks skipped)');
    } else {
      const admin = (
        await call('POST', '/admin/auth/login', null, { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
      ).body.token;
      const list = async () => (await call('GET', '/admin/reports', admin)).body;
      const mine = (await list()).find((r) => r.reported_name === 'boss' && r.reason === 'scam' && !r.closed_at);
      ok('admin sees it, and how often they were reported', mine?.times_reported === 2, mine);
      const full = (await call('GET', `/admin/reports/${mine.id}`, admin)).body;
      ok('with the note and who sent what', full.note === 'Asked for money' && full.messages[0].from === 'reported' && /£50/.test(full.messages[0].body) && full.messages.at(-1).from === 'reporter', full.messages);
      await call('DELETE', `/employer/jobs/${job}`, boss.token);
      const kept = (await call('GET', `/admin/reports/${mine.id}`, admin)).body;
      ok('deleting the role keeps the evidence', kept.messages?.length === full.messages.length && kept.job_title === `Safety One ${stamp}`);
      const close = (outcome) => call('PATCH', `/admin/reports/${mine.id}`, admin, { outcome });
      ok('bad outcome refused', (await close('x')).status === 400);
      ok('unknown report', (await call('GET', '/admin/reports/x', admin)).status === 404);

      const jobReport = (await list()).find((r) => r.reporter_name === 'fresh');
      ok('admin sees it is about a job', jobReport.about_job === true && jobReport.job_title === `Safety Two ${stamp}`, jobReport);
      ok('chat reports are not', mine.about_job === false);
      const jobFull = (await call('GET', `/admin/reports/${jobReport.id}`, admin)).body;
      ok('with a copy of the listing', jobFull.job.description === 'd' && jobFull.messages.length === 0 && jobFull.job_status === 'active');
      const adminSet = (status) => call('PATCH', `/admin/jobs/${second}/status`, admin, { status });
      const bossSet = (status) => call('PATCH', `/employer/jobs/${second}/status`, boss.token, { status });
      await bossSet('closed');
      ok('employer can re-open a role they closed', (await bossSet('active')).status === 200);
      await adminSet('closed');
      ok('removed job cannot be re-opened', (await bossSet('active')).status === 403);
      ok('or reposted', (await call('POST', `/employer/jobs/${second}/repost`, boss.token)).status === 403);
      ok('employer sees it was removed', (await call('GET', '/employer/jobs', boss.token)).body.jobs.find((j) => j.id === second).taken_down === true);
      ok('and it is hidden', (await call('GET', `/jobs?search=Safety Two ${stamp}`)).body.length === 0);
      await adminSet('active');
      await bossSet('closed');
      ok('admin can put it back for good', (await bossSet('active')).status === 200);

      const listed = async () => (await call('GET', `/jobs?search=Safety Two ${stamp}`)).body.length;
      const suspend = (status) => call('PATCH', `/admin/users/${boss.id}`, admin, { status });
      ok('role is live before suspension', (await listed()) === 1);
      await suspend('suspended');
      undoSuspension = () => suspend('active');
      ok('suspending hides their roles', (await listed()) === 0);
      ok('and stops applications', (await call('POST', `/jobs/${second}/apply`, cand.token)).status === 404);
      ok('and signs them out', (await call('GET', '/messages', boss.token)).status === 403);
      await undoSuspension();
      undoSuspension = null;
      ok('reinstating brings the roles back', (await listed()) === 1);

      ok('close it', (await close('action')).status === 200);
      ok('cannot close twice', (await close('no_action')).status === 404);
      ok('outcome recorded', (await list()).find((r) => r.id === mine.id).outcome === 'action');
      const log = (await call('GET', '/admin/audit?limit=20', admin)).body.rows;
      ok('in the audit log', log.some((l) => l.action === 'report.close' && l.target_id === mine.id));
      const app2 = (await call('POST', `/jobs/${second}/apply`, cand.token)).body.application.id;
      ok('can report again once closed', (await call('POST', '/reports', cand.token, { application_id: app2, reason: 'fake' })).status === 201);
    }
  } catch (err) {
    ok('ran to the end', false, err.stack);
  } finally {
    if (undoSuspension) await undoSuspension();
    for (const t of accounts) await call('DELETE', '/auth/account', t);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
