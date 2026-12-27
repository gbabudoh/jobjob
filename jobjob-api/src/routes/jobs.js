const express = require('express');
const { query, withTransaction } = require('../db');
const cache = require('../utils/cache');
const { authenticate } = require('../middleware/auth');
const { check, asyncRoute } = require('../utils/validate');
const { getPlace, matchPlace, labelOf, isRemote } = require('../utils/places');
const { pushTo } = require('../utils/push');
const { LISTING_DAYS, liveClause, listedAt, freshExpiry } = require('../utils/listing');
const { blockState } = require('../utils/blocks');

const router = express.Router();

// GET /api/jobs?category_id=&search=&nation=&region=&town=&remote=1&limit=&offset=
router.get(
  '/',
  asyncRoute(async (req, res) => {
    const { category_id, search } = req.query;
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);

    const params = [];
    const where = [liveClause('j')];

    if (category_id) {
      params.push(Number(category_id));
      where.push(`j.category_id = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim().slice(0, 100)}%`);
      const p = `$${params.length}`;
      where.push(`(j.title ILIKE ${p} OR j.location ILIKE ${p} OR u.company_name ILIKE ${p})`);
    }
    for (const field of ['nation', 'region', 'town']) {
      if (typeof req.query[field] === 'string' && req.query[field]) {
        params.push(req.query[field]);
        where.push(`j.${field} = $${params.length}`);
      }
    }
    if (req.query.remote === '1') where.push('j.is_remote');
    params.push(limit, offset);

    const load = () => query(
      `SELECT j.id, j.title, j.description, j.location, j.salary_range,
              j.status, j.created_at,
              j.expires_at, ${listedAt('j')} AS listed_at,
              j.category_id, c.name AS category_name,
              u.company_name, u.full_name AS employer_name
         FROM jobs j
         JOIN users u      ON j.employer_id = u.id
         LEFT JOIN categories c ON j.category_id = c.id
        WHERE ${where.join(' AND ')}
        ORDER BY ${listedAt('j')} DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    ).then((r) => r.rows);

    const key = `jobs:${where.join()}:${JSON.stringify(params)}`;
    cache.send(req, res, await cache.remember(key, 10, load));
  })
);

// GET /api/jobs/:id
router.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT j.*, u.company_name, c.name AS category_name
         FROM jobs j
         JOIN users u ON j.employer_id = u.id
         LEFT JOIN categories c ON j.category_id = c.id
        WHERE j.id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Role not found.' });
    // Candidates reach an employer by applying, then messaging.
    const { contact_email, contact_phone, ...job } = rows[0];
    res.json(job);
  })
);

const LISTING_PRICE_GBP = 4.99;

/** Returns { cap, active_count, free_listings_used, paid_listing_credits, free_remaining } for an employer. */
async function capStatus(employerId) {
  const { rows } = await query(
    `SELECT u.job_listing_cap AS cap,
            u.free_listings_used,
            u.paid_listing_credits,
            GREATEST(0, u.job_listing_cap - u.free_listings_used)::int AS free_remaining,
            COUNT(j.id) FILTER (WHERE ${liveClause('j')})::int AS active_count
       FROM users u
       LEFT JOIN jobs j ON j.employer_id = u.id
      WHERE u.id = $1
      GROUP BY u.job_listing_cap, u.free_listings_used, u.paid_listing_credits`,
    [employerId]
  );
  return (
    rows[0] || {
      cap: 0,
      active_count: 0,
      free_listings_used: 0,
      paid_listing_credits: 0,
      free_remaining: 0,
    }
  );
}

/**
 * Where a new role is: { remote: true }, or { place_id } from GET /api/places.
 * Older versions of the app send `location` as text, which is matched if it can be.
 */
function readLocation({ remote, place_id, location }) {
  if (remote === true) return { location: 'Remote', is_remote: true, place: null };
  if (place_id !== undefined) {
    const place = getPlace(place_id);
    return place ? { location: labelOf(place), is_remote: false, place } : null;
  }
  const text = typeof location === 'string' ? location.trim() : '';
  if (!text || text.length > 150) return null;
  return isRemote(text)
    ? { location: text, is_remote: true, place: null }
    : { location: text, is_remote: false, place: matchPlace(text) };
}

// POST /api/jobs — employer publishes a role (capped)
router.post(
  '/',
  authenticate(['employer']),
  asyncRoute(async (req, res) => {
    const { category_id, title, description, salary_range, contact_email, contact_phone } = req.body;

    const { errors, values } = check({
      title: { value: title, required: true, max: 150 },
      description: { value: description, required: true, max: 8000 },
      salary_range: { value: salary_range, max: 100 },
      contact_email: { value: contact_email, required: true, type: 'email' },
      contact_phone: { value: contact_phone, max: 30 },
    });
    const where = readLocation(req.body);
    if (!where) errors.push('Choose where the role is');
    if (errors.length) return res.status(400).json({ error: errors.join('. ') });

    const { cap, free_listings_used, paid_listing_credits, free_remaining } = await capStatus(
      req.user.id
    );
    if (free_remaining <= 0 && paid_listing_credits <= 0) {
      return res.status(402).json({
        error: `You have used your ${cap} free listings. Purchase a listing credit (£${LISTING_PRICE_GBP.toFixed(2)}) to publish another role.`,
        code: 'PAYMENT_REQUIRED',
        price_gbp: LISTING_PRICE_GBP,
        cap,
        free_listings_used,
        paid_listing_credits,
      });
    }

    const useFree = free_remaining > 0;
    // Together, so a failure cannot use up a listing without publishing the role.
    const { rows } = await withTransaction(async (client) => {
      await client.query(
        useFree
          ? 'UPDATE users SET free_listings_used = free_listings_used + 1 WHERE id = $1'
          : 'UPDATE users SET paid_listing_credits = GREATEST(0, paid_listing_credits - 1) WHERE id = $1',
        [req.user.id]
      );

      return client.query(
        `INSERT INTO jobs (employer_id, category_id, title, description, location,
                           salary_range, contact_email, contact_phone, is_remote, nation, region, town,
                           expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, ${freshExpiry()})
         RETURNING *`,
        [
          req.user.id,
          category_id ? Number(category_id) : null,
          values.title,
          values.description,
          where.location,
          values.salary_range,
          values.contact_email,
          values.contact_phone,
          where.is_remote,
          where.place?.nation ?? null,
          where.place?.region ?? null,
          where.place?.town ?? null,
        ]
      );
    });
    cache.clear();
    res.status(201).json(rows[0]);
  })
);

// POST /api/jobs/:jobId/apply — candidate applies (CV required)
router.post(
  '/:jobId/apply',
  authenticate(['candidate']),
  asyncRoute(async (req, res) => {
    const cv = await query('SELECT id FROM cvs WHERE candidate_id = $1', [req.user.id]);
    if (!cv.rows.length) {
      return res.status(400).json({ error: 'Build your CV first before applying.', code: 'NO_CV' });
    }

    const job = await query(
      `SELECT j.id, j.employer_id, ${blockState('$2', 'j.employer_id')} AS blocked
         FROM jobs j WHERE j.id = $1 AND ${liveClause('j')}`,
      [req.params.jobId, req.user.id]
    );
    if (!job.rows.length) {
      return res.status(404).json({ error: 'That role is no longer accepting applications.' });
    }
    if (job.rows[0].blocked) {
      return res.status(403).json({
        error:
          job.rows[0].blocked === 'mine'
            ? 'You blocked this employer. Unblock them in Account to apply.'
            : 'You cannot apply to this role.',
        code: 'BLOCKED',
      });
    }

    try {
      const { rows } = await query(
        'INSERT INTO applications (job_id, candidate_id) VALUES ($1, $2) RETURNING *',
        [req.params.jobId, req.user.id]
      );
      pushTo(job.rows[0].employer_id, 'applied', rows[0].id);
      return res.status(201).json({ message: 'Applied successfully!', application: rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'You have already applied to this role.' });
      }
      throw err;
    }
  })
);

module.exports = { router, capStatus, LISTING_DAYS, LISTING_PRICE_GBP };
