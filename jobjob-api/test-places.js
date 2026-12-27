/**
 * UK locations: finding a town, posting a role there and filtering by it.
 * Usage: BASE=http://localhost:4000 node test-places.js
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
  const employer = async (n) => {
    const r = await call('POST', '/auth/register', null, {
      email: `places${n}_${stamp}@test.local`, password: 'TestPassword123', role: 'employer', full_name: 'Places', company_name: `Places ${stamp}`,
    });
    if (r.status !== 201) throw new Error(`register: ${JSON.stringify(r.body)}`);
    accounts.push(r.body.token);
    return r.body.token;
  };

  try {
    const find = async (q) => (await call('GET', `/places?q=${encodeURIComponent(q)}`)).body;
    console.log('\nFinding a town');
    ok('starts-with, biggest first', (await find('manch'))[0].label === 'Manchester, North West');
    ok('one letter finds nothing', (await find('m')).length === 0);
    ok('nonsense finds nothing', (await find('zzzz')).length === 0);
    ok('odd input is safe', (await call('GET', '/places?q[]=a&q[]=b')).status === 200 && (await find('%_\'"(')).length === 0);
    const newports = await find('Newport');
    ok('same-named towns can be told apart', new Set(newports.map((p) => p.area)).size === newports.length, newports);
    for (const [typed, label] of [
      ['Edinburgh', 'Edinburgh, Scotland'], ['cardiff', 'Cardiff, Wales'], ['belfast', 'Belfast, Northern Ireland'],
      ['derry', 'Derry/Londonderry, Northern Ireland'], ['saint andrews', 'St Andrews, Scotland'], ['hull', 'Hull, Yorkshire and The Humber'],
      ['croydon', 'Croydon, London'], ['london', 'London'],
    ]) ok(`${typed} is ${label}`, (await find(typed))[0]?.label === label, (await find(typed))[0]);

    console.log('\nPosting');
    const before = (await call('GET', '/places/jobs')).body;
    const a = await employer(1);
    const b = await employer(2);
    const c = await employer(3);
    const post = (token, where) => call('POST', '/jobs', token, { title: `Role ${stamp}`, description: 'd', contact_email: 'a@test.local', ...where });
    ok('a place is needed', (await post(a, {})).status === 400);
    ok('an unknown place is refused', (await post(a, { place_id: 999999999 })).status === 400);
    ok('an empty place is refused', (await post(a, { place_id: null })).status === 400);
    const free = async (t) => (await call('GET', '/employer/jobs', t)).body;
    ok('refusals do not use up a free listing', (await free(a)).free_listings_used === 0 || !('free_listings_used' in (await free(a))), await free(a));
    const id = async (q) => (await find(q))[0].id;
    const perth = (await post(a, { place_id: await id('perth') })).body;
    ok('saved with nation, area and town', perth.location === 'Perth, Scotland' && perth.nation === 'Scotland' && perth.town === 'Perth' && perth.country === 'GB' && perth.is_remote === false, perth);
    await post(a, { place_id: await id('bury') });
    const remote = (await post(b, { remote: true })).body;
    ok('remote role', remote.location === 'Remote' && remote.is_remote === true && remote.nation === null, remote);
    const typed = (await post(b, { location: 'Swansea, UK' })).body;
    ok('older app: typed town is matched', typed.location === 'Swansea, UK' && typed.nation === 'Wales' && typed.town === 'Swansea', typed);
    const vague = (await post(c, { location: 'Near the river' })).body;
    ok('older app: unclear text is kept, not guessed', vague.location === 'Near the river' && vague.nation === null, vague);

    console.log('\nFiltering');
    const list = async (q) => (await call('GET', `/jobs?limit=100&search=${encodeURIComponent(`Role ${stamp}`)}${q}`)).body.map((j) => j.location).sort();
    ok('no filter shows all five', (await list('')).length === 5);
    ok('nation', (await list('&nation=Scotland')).join() === 'Perth, Scotland');
    ok('region', (await list('&nation=England&region=North%20West')).join() === 'Bury, North West');
    ok('town', (await list('&nation=England&region=North%20West&town=Bury')).join() === 'Bury, North West');
    ok('empty area', (await list('&nation=England&region=London')).length === 0);
    ok('remote', (await list('&remote=1')).join() === 'Remote');
    ok('injection is just text', (await list("&nation='%20OR%201=1--")).length === 0);
    const after = (await call('GET', '/places/jobs')).body;
    const of = (tree, name) => tree.nations.find((n) => n.name === name);
    ok('all four nations listed', after.nations.map((n) => n.name).join() === 'England,Scotland,Wales,Northern Ireland', after);
    ok('counts add up', after.total === before.total + 5 && after.remote === before.remote + 1 && of(after, 'Scotland').count === of(before, 'Scotland').count + 1);
    ok('only places with roles below that', after.nations.every((n) => n.regions.every((r) => r.count > 0 && r.towns.every((t) => t.count > 0))));
    await call('PATCH', `/employer/jobs/${perth.id}/status`, a, { status: 'closed' });
    ok('closed roles are not counted', of((await call('GET', '/places/jobs')).body, 'Scotland').count === of(before, 'Scotland').count);
  } catch (err) {
    ok('ran to the end', false, err.stack);
  } finally {
    for (const t of accounts) await call('DELETE', '/auth/account', t);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
