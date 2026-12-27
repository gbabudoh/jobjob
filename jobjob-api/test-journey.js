/**
 * The application journey: reviewed, shortlisted, interview, hired, not selected.
 * Usage: BASE=http://localhost:4000 node test-journey.js
 * Registers throwaway accounts and deletes them at the end.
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
  const accounts = [];
  const register = async (name, role) => {
    const r = await call('POST', '/auth/register', null, {
      email: `${name}_${stamp}@test.local`, password: 'TestPassword123', role, full_name: name, company_name: `${name} Ltd`,
    });
    if (r.status !== 201) throw new Error(`register ${name}: ${JSON.stringify(r.body)}`);
    accounts.push(r.body.token);
    return r.body.token;
  };

  try {
    const boss = await register('boss', 'employer');
    const rival = await register('rival', 'employer');
    const cand = await register('cand', 'candidate');
    const other = await register('other', 'candidate');
    const job = (await call('POST', '/jobs', boss, { title: 'Baker', description: 'd', location: 'Leeds', contact_email: 'a@test.local' })).body;
    const apply = async (t) => {
      await call('POST', '/cv', t, { location: 'Leeds', phone: '07700 900111' });
      return (await call('POST', `/jobs/${job.id}/apply`, t)).body.application.id;
    };
    const id = await apply(cand);
    const app = `/employer/applications/${id}`;
    const to = (status, t = boss, path = app) => call('PATCH', `${path}/status`, t, { status });
    const thread = async (t = cand) => (await call('GET', `/messages/${id}`, t)).body;
    const unread = async (t) => (await call('GET', '/messages/badges', t)).body.unread;
    const mine = async () => (await call('GET', '/cv/applications', cand)).body[0];
    const inbox = async (t) => (await call('GET', '/messages', t)).body;

    console.log('\nReviewed');
    ok('listing applicants does not review them', (await call('GET', '/employer/submit-box', boss)).body[0].application_status === 'pending');
    ok('another employer cannot open it', (await call('GET', app, rival)).status === 404);
    ok('a candidate cannot open it', (await call('GET', app, cand)).status === 403);
    ok('malformed id is a 404', (await call('GET', '/employer/applications/abc', boss)).status === 404);
    ok('still new, nobody told', (await mine()).status === 'pending' && (await unread(cand)) === 0);
    const opened = (await call('GET', app, boss)).body;
    ok('opening it marks it reviewed', opened.application_status === 'reviewed', opened);
    ok('contact details stay hidden', opened.phone === null && opened.candidate_email === null, opened);
    ok('candidate is told', (await unread(cand)) === 1);
    await Promise.all([1, 2, 3].map(() => call('GET', app, boss)));
    ok('only once', (await unread(cand)) === 1);
    ok('it does not fill the employer inbox', (await inbox(boss)).length === 0);
    const box = await inbox(cand);
    ok('it is in the candidate inbox', box.length === 1 && box[0].with_name === 'boss Ltd' && /looked at your CV/.test(box[0].last_body), box);
    ok('progress lists the step', (await mine()).reached.join() === 'reviewed', await mine());

    console.log('\nRead receipts');
    await call('POST', `/messages/${id}`, cand, { body: 'Hello' });
    ok('unread at first', (await thread()).messages[0].read_at === null);
    await thread(boss);
    ok('shows read once opened', Boolean((await thread()).messages[0].read_at));

    console.log('\nShortlisted');
    ok('another employer cannot', (await to('shortlisted', rival)).status === 404);
    ok('cannot go back to new', (await to('pending')).status === 400);
    ok('unknown status refused', (await to('boss')).status === 400);
    const before = (await thread()).messages.length;
    const taps = await Promise.all([to('shortlisted'), to('shortlisted')]);
    ok('double tap is safe', taps.every((r) => r.status === 200), taps);
    ok('and tells them once', (await thread()).messages.length === before + 1);
    ok('message names the role', /shortlisted for Baker/.test((await thread()).messages[0].body) && (await thread()).messages[0].kind === 'shortlisted');
    ok('cannot go back to reviewed', (await to('reviewed')).status === 409);

    console.log('\nInterview');
    const day = (n) => new Date(Date.now() + n * 86400000).toISOString();
    const book = (b, t = boss) => call('POST', `${app}/interviews`, t, b);
    for (const [why, b] of [
      ['no time', { mode: 'phone' }],
      ['a past time', { mode: 'phone', starts_at: day(-1) }],
      ['a time years away', { mode: 'phone', starts_at: day(800) }],
      ['an unknown type', { mode: 'fax', starts_at: day(2) }],
      ['in person without an address', { mode: 'in_person', starts_at: day(2) }],
      ['a script as a video link', { mode: 'video', starts_at: day(2), place: 'javascript:alert(1)' }],
      ['a long note', { mode: 'phone', starts_at: day(2), note: 'x'.repeat(1001) }],
    ]) ok(`refuses ${why}`, (await book(b)).status === 400);
    ok('another employer cannot invite', (await book({ mode: 'phone', starts_at: day(2) }, rival)).status === 404);
    ok('invite sent', (await book({ mode: 'video', starts_at: day(2), place: 'meet.example.com/abc', note: 'Bring ID' })).status === 200);
    const first = (await thread()).messages[0];
    ok('card has the details', first.kind === 'interview' && first.interview.place === 'https://meet.example.com/abc' && first.interview.note === 'Bring ID' && !Number.isNaN(new Date(first.interview.starts_at).getTime()), first);
    ok('status moves to interview', (await mine()).status === 'interview' && (await mine()).interview.id === first.interview.id);
    ok('the employer inbox now has it', (await inbox(boss)).length === 1);
    const reply = (i, body, t = cand) => call('POST', `/interviews/${i}/reply`, t, body);
    ok('another candidate cannot answer', (await reply(first.interview.id, { answer: 'accepted' }, other)).status === 404);
    ok('the employer cannot answer', (await reply(first.interview.id, { answer: 'accepted' }, boss)).status === 403);
    ok('unknown answers refused', (await reply(first.interview.id, { answer: 'toString' })).status === 400);
    ok('another time needs a suggestion', (await reply(first.interview.id, { answer: 'new_time' })).status === 400);
    ok('asks for another time', (await reply(first.interview.id, { answer: 'new_time', note: 'Friday after 2' })).status === 200);
    ok('employer sees the request', (await unread(boss)) === 1 && /Friday after 2/.test((await thread(boss)).messages[0].body));
    ok('new time sent', (await book({ mode: 'in_person', starts_at: day(3), place: '1 High St' })).status === 200);
    const cards = (await thread()).messages.filter((m) => m.kind === 'interview').map((m) => m.interview);
    ok('it replaces the old one', cards.length === 2 && cards[0].state === 'invited' && cards[1].state === 'replaced', cards);
    ok('the old one cannot be accepted', (await reply(cards[1].id, { answer: 'accepted' })).status === 409);
    ok('the new one can', (await reply(cards[0].id, { answer: 'accepted' })).status === 200);
    ok('employer sees it accepted', (await call('GET', app, boss)).body.interview.state === 'accepted');
    ok('an in-person interview shares nothing', (await call('GET', app, boss)).body.phone === null);

    console.log('\nSharing contact details');
    // Every place an employer reads an application from must agree.
    const seen = async (path = id) => {
      const one = (await call('GET', `/employer/applications/${path}`, boss)).body;
      const box = (await call('GET', '/employer/submit-box', boss)).body.find((r) => r.application_id === path);
      const role = (await call('GET', `/employer/jobs/${job.id}/applications`, boss)).body.find((r) => r.id === path);
      const views = [[one.phone, one.candidate_email], [box.phone, box.candidate_email], [role.cv.phone, role.candidate_email]];
      const [first] = views.map((v) => JSON.stringify(v.map(Boolean)));
      return views.every((v) => JSON.stringify(v.map(Boolean)) === first) ? first : `disagree ${JSON.stringify(views)}`;
    };
    const NONE = '[false,false]';
    const PHONE = '[true,false]';
    const BOTH = '[true,true]';
    await book({ mode: 'phone', starts_at: day(4) });
    const ring = (await thread()).messages[0].interview.id;
    ok('phone interview offered: hidden', (await seen()) === NONE, await seen());
    await call('POST', '/cv', cand, { location: 'Leeds', phone: ' ' });
    const noNumber = await reply(ring, { answer: 'accepted' });
    ok('accepting needs a number to call', noNumber.status === 409 && /phone number/.test(noNumber.body.error), noNumber);
    await call('POST', '/cv', cand, { location: 'Leeds', phone: '07700 900111' });
    await reply(ring, { answer: 'accepted' });
    ok('accepted: phone only', (await seen()) === PHONE, await seen());
    await call('POST', '/blocks', cand, { application_id: id });
    ok('hidden again after a block', (await seen()) === NONE, await seen());
    await call('DELETE', `/blocks/${job.employer_id}`, cand);
    ok('back after unblocking', (await seen()) === PHONE, await seen());
    await reply(ring, { answer: 'declined' });
    ok('declined: hidden', (await seen()) === NONE, await seen());

    console.log('\nOutcome');
    ok('hired', (await to('hired')).status === 200);
    ok('hired: phone and email', (await seen()) === BOTH, await seen());
    ok('candidate is congratulated', /Congratulations/.test((await thread()).messages[0].body) && (await mine()).status === 'hired');
    ok('hired is final', (await to('rejected')).status === 409);
    ok('no answers after the outcome', (await reply(cards[0].id, { answer: 'declined' })).status === 409);

    const second = `/employer/applications/${await apply(other)}`;
    ok('cannot hire someone unopened', (await to('hired', boss, second)).status === 409);
    await call('POST', `${second}/interviews`, boss, { mode: 'phone', starts_at: day(1) });
    await reply((await call('GET', second, boss)).body.interview.id, { answer: 'accepted' }, other);
    ok('second candidate shares their phone', (await seen(second.split('/').pop())) === PHONE);
    ok('not selected', (await to('rejected', boss, second)).status === 200);
    ok('not selected: hidden', (await seen(second.split('/').pop())) === NONE);
    ok('which cancels the interview', (await call('GET', second, boss)).body.interview === null);
    ok('can be reconsidered', (await to('shortlisted', boss, second)).status === 200);
  } catch (err) {
    ok('ran to the end', false, err.stack);
  } finally {
    for (const t of accounts) await call('DELETE', '/auth/account', t);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
