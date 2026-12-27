/**
 * UK towns, for picking a role's location. The list ships with the API
 * (data/uk-places.json, biggest first); scripts/build-places.js rebuilds it.
 */
const NATIONS = ['England', 'Scotland', 'Wales', 'Northern Ireland'];

/** Other names people type for a town. */
const ALSO = { Hull: ['Kingston upon Hull'], 'Derry/Londonderry': ['Derry', 'Londonderry'], 'Newcastle upon Tyne': ['Newcastle'] };

/** Lower case, no accents or punctuation, "Saint" as "St". */
const plain = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bsaint\b/g, 'st')
    .trim();

const PLACES = require('../../data/uk-places.json').map(([id, town, district, region, nation]) => ({
  id,
  town,
  district,
  region,
  nation,
  names: [town, ...(ALSO[town] || [])].map(plain),
  area: plain([district, region, nation].join(' ')),
}));
const byId = new Map(PLACES.map((p) => [p.id, p]));

/** What a job card shows: "Bury, North West", "Croydon, London", "Perth, Scotland". */
function labelOf({ town, region, nation }) {
  const wider = nation === 'England' ? region : nation;
  return town === wider ? town : `${town}, ${wider}`;
}

/** The parts of an address people add after the town that say nothing extra. */
const FILLER = /\b(uk|united kingdom|great britain|gb)\b/g;

/** "Newport, Wales" -> town "newport", area "wales". */
function split(text) {
  const [town, ...rest] = String(text).split(',').map((part) => plain(part).replace(FILLER, '').trim());
  return { town, area: rest.filter(Boolean).join(' ') };
}

/** Best matches for what someone has typed so far: exact, then "starts with", then any word. */
function searchPlaces(text, limit = 8) {
  const { town, area } = split(text);
  if (town.length < 2) return [];
  const found = [[], [], []];
  for (const p of PLACES) {
    if (area && !area.split(' ').every((word) => p.area.includes(word))) continue;
    if (p.names.includes(town)) found[0].push(p);
    else if (p.names.some((n) => n.startsWith(town))) found[1].push(p);
    else if (p.names.some((n) => n.includes(` ${town}`))) found[2].push(p);
  }
  return found.flat().slice(0, limit);
}

/** So well known that the name alone means this one: "Newport" is the Welsh city. */
const WELL_KNOWN = new Set(PLACES.slice(0, 100));

/** The place a typed location means, or null when it is unclear. Never a guess. */
function matchPlace(text) {
  const { town, area } = split(text);
  const exact = searchPlaces(text, Infinity).filter((p) => p.names.includes(town));
  const [best] = exact;
  return best && (exact.length === 1 || area || WELL_KNOWN.has(best)) ? best : null;
}

const isRemote = (text) => /\bremote\b/i.test(String(text));

module.exports = { NATIONS, getPlace: (id) => byId.get(Number(id)) || null, searchPlaces, matchPlace, labelOf, isRemote };
