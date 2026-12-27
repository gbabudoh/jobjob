/**
 * Rebuilds data/uk-places.json, the list of UK towns behind the location picker.
 * Only needed to refresh the list. Usage:
 *   1. Download and unzip https://download.geonames.org/export/dump/cities500.zip
 *   2. node scripts/build-places.js path/to/cities500.txt
 *
 * Towns: GeoNames (CC BY 4.0). Nation, region and council area of each one:
 * postcodes.io (Open Government Licence; Royal Mail, OS and ONS data).
 */
const fs = require('fs');
const path = require('path');

const BATCH = 100; // the most postcodes.io takes
const SKIP = new Set(['PPLH', 'PPLQ', 'PPLW', 'PPLCH', 'STLMT']); // historical or abandoned

/** Everyday names, where GeoNames uses another. */
const RENAME = { 'Kingston upon Hull': 'Hull', Derry: 'Derry/Londonderry' };
const tidy = (name) => {
  const clean = name.replace(/^(Saint|St\.) /, 'St ').replace(/’/g, "'").replace(/,.*$/, '');
  return RENAME[clean] || clean;
};
/** "Bristol, City of" and "Herefordshire, County of" read better the short way. */
const tidyArea = (name) => name.replace(/, (City|County) of$/, '');

/** London boroughs and areas people search for that GeoNames has no town for. */
const LONDON = [
  'Camden', 'Enfield', 'Haringey', 'Havering', 'Lewisham', 'Newham', 'Redbridge', 'Southwark',
  'Tower Hamlets', 'Waltham Forest', 'Westminster',
].map((name, i) => ({ id: i + 1, town: name, district: name, region: 'London', nation: 'England', population: 250000 }));

const places = fs
  .readFileSync(process.argv[2], 'utf8')
  .split('\n')
  .map((line) => line.split('\t'))
  .filter((c) => c[8] === 'GB' && !SKIP.has(c[7]) && !/County Borough$/.test(c[1]))
  .map((c) => ({ id: Number(c[0]), town: tidy(c[1]), lat: Number(c[4]), lon: Number(c[5]), population: Number(c[14]) }));

async function lookUp(batch, radius) {
  const res = await fetch('https://api.postcodes.io/postcodes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      geolocations: batch.map((p) => ({ latitude: p.lat, longitude: p.lon, limit: 1, radius })),
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`postcodes.io answered ${res.status}`);
  (await res.json()).result.forEach(({ result }, i) => {
    const at = result?.[0];
    if (at) Object.assign(batch[i], { nation: at.country, district: tidyArea(at.admin_district), region: at.region || tidyArea(at.admin_district) });
  });
}

(async () => {
  for (const radius of [500, 2000]) {
    const todo = places.filter((p) => !p.nation);
    const batches = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    for (let i = 0; i < batches.length; i += 4) {
      await Promise.all(batches.slice(i, i + 4).map((b) => lookUp(b, radius)));
    }
  }

  const seen = new Set();
  const out = [...places, ...LONDON]
    .filter((p) => p.nation && p.region)
    .sort((a, b) => b.population - a.population)
    .filter((p) => {
      const key = `${p.town}|${p.district}`;
      return !seen.has(key) && seen.add(key);
    })
    .map(({ id, town, district, region, nation }) => [id, town, district, region, nation]);
  // Biggest first, which is also the order suggestions are offered in.
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'uk-places.json'), `[\n${out.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`);
  console.log(`${out.length} places saved, ${places.length + LONDON.length - out.length} left out.`);
})();
