const express = require('express');
const { query } = require('../db');
const { asyncRoute } = require('../utils/validate');
const { NATIONS, searchPlaces, labelOf } = require('../utils/places');
const cache = require('../utils/cache');
const { liveClause } = require('../utils/listing');

const router = express.Router();

// GET /api/places?q=man — UK towns matching what has been typed, best first
router.get('/', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : '';
  res.json(
    searchPlaces(q).map((p) => ({
      id: p.id,
      town: p.town,
      label: labelOf(p),
      area: [...new Set([p.district, p.region, p.nation])].filter((name) => name !== p.town).join(', '),
    }))
  );
});

async function countByPlace() {
  const { rows } = await query(
    `SELECT j.is_remote, j.nation, j.region, j.town, COUNT(*)::int AS count
       FROM jobs j WHERE ${liveClause('j')}
      GROUP BY 1, 2, 3, 4`
  );
  const sum = (list) => list.reduce((n, r) => n + r.count, 0);
  const group = (list, key, inner) =>
    [...new Set(list.map((r) => r[key]))].sort().map((name) => {
      const own = list.filter((r) => r[key] === name);
      return { name, count: sum(own), ...inner?.(own) };
    });

  const placed = rows.filter((r) => r.nation);
  return {
    total: sum(rows),
    remote: sum(rows.filter((r) => r.is_remote)),
    // Every nation is listed, even at zero. Below that, only places with roles.
    nations: NATIONS.map((name) => {
      const own = placed.filter((r) => r.nation === name);
      return {
        name,
        count: sum(own),
        regions: group(own, 'region', (inRegion) => ({ towns: group(inRegion, 'town') })),
      };
    }),
  };
}

// GET /api/places/jobs — how many live roles there are in each place.
// { total, remote, nations: [{ name, count, regions: [{ name, count, towns: [{ name, count }] }] }] }
router.get(
  '/jobs',
  asyncRoute(async (req, res) => cache.send(req, res, await cache.remember('places', 10, countByPlace)))
);

module.exports = router;
