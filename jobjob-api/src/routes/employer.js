const express = require('express');
const Stripe = require('stripe');
const { query, withTransaction } = require('../db');
const cache = require('../utils/cache');
const { authenticate } = require('../middleware/auth');
const { asyncRoute, isUuid } = require('../utils/validate');
const { capStatus, LISTING_PRICE_GBP } = require('./jobs');
const { LISTING_DAYS, liveClause, freshExpiry } = require('../utils/listing');
const { advance, JOURNEY_COLS } = require('../utils/journey');
const { readInterview } = require('../utils/interview');
const { pushTo } = require('../utils/push');
const { hasBlocked, isBlocked, blockState, BLOCKED } = require('../utils/blocks');

const TAKEN_DOWN = {
  error: 'JOBJOB removed this role. Contact support@jobjob.co.uk if you think this is a mistake.',
  code: 'TAKEN_DOWN',
};

const getStripe = () => {
  const key = process.env.STRIPE_SECRET_KEY;
  return key ? new Stripe(key) : null;
};

const router = express.Router();
router.use(authenticate(['employer']));

// GET /api/employer/candidates — search CVs whose owners opted in.
// Contact details are left out: see EMAIL and PHONE below.
router.get(
  '/candidates',
  asyncRoute(async (req, res) => {
    const q = (req.query.search || '').trim();
    const location = (req.query.location || '').trim();
    const params = [req.user.id];
    const where = ["u.role = 'candidate'", "u.status = 'active'", 'c.is_searchable', `NOT ${isBlocked('$1', 'u.id')}`];

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      where.push(
        `(u.full_name ILIKE $${idx} OR c.summary ILIKE $${idx} OR array_to_string(c.skills, ',') ILIKE $${idx}
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(c.experience) e WHERE e->>'role' ILIKE $${idx}))`
      );
    }
    if (location) {
      params.push(`%${location}%`);
      where.push(`c.location ILIKE $${params.length}`);
    }

    const { rows } = await query(
      `SELECT u.id, u.full_name,
              c.location, c.summary, c.experience, c.education, c.skills, c.updated_at
         FROM users u
         INNER JOIN cvs c ON c.candidate_id = u.id
        WHERE ${where.join(' AND ')}
        ORDER BY c.updated_at DESC
        LIMIT 50`,
      params
    );
    res.json(rows);
  })
);

/** A candidate this employer may see through search. */
const findCandidate = async (id, employerId) => {
  if (!isUuid(id)) return null;
  const { rows } = await query(
    `SELECT u.id, u.full_name, c.location, c.summary, c.experience, c.education, c.skills
       FROM users u JOIN cvs c ON c.candidate_id = u.id
      WHERE u.id = $1 AND u.role = 'candidate' AND u.status = 'active' AND c.is_searchable
        AND NOT ${isBlocked('u.id', '$2')}`,
    [id, employerId]
  );
  return rows[0] || null;
};

// GET /api/employer/candidates/:id — one CV, plus the live roles to invite them to
router.get(
  '/candidates/:id',
  asyncRoute(async (req, res) => {
    const candidate = await findCandidate(req.params.id, req.user.id);
    if (!candidate) return res.status(404).json({ error: 'This candidate is no longer available.' });

    const { rows: roles } = await query(
      `SELECT j.id, j.title, j.location,
              CASE WHEN EXISTS (SELECT 1 FROM applications a WHERE a.job_id = j.id AND a.candidate_id = $2) THEN 'applied'
                   WHEN EXISTS (SELECT 1 FROM invites i WHERE i.job_id = j.id AND i.candidate_id = $2) THEN 'invited'
              END AS state
         FROM jobs j
        WHERE j.employer_id = $1 AND ${liveClause('j')}
        ORDER BY j.created_at DESC`,
      [req.user.id, candidate.id]
    );
    res.json({ ...candidate, roles });
  })
);

// POST /api/employer/candidates/:id/invites — { job_id }
router.post(
  '/candidates/:id/invites',
  asyncRoute(async (req, res) => {
    const candidate = await findCandidate(req.params.id, req.user.id);
    if (!candidate) return res.status(404).json({ error: 'This candidate is no longer available.' });

    const jobId = req.body.job_id;
    const job = isUuid(jobId)
      ? await query(
          `SELECT EXISTS (SELECT 1 FROM applications a WHERE a.job_id = j.id AND a.candidate_id = $3) AS applied
             FROM jobs j WHERE j.id = $1 AND j.employer_id = $2 AND ${liveClause('j')}`,
          [jobId, req.user.id, candidate.id]
        )
      : { rows: [] };
    if (!job.rows[0]) return res.status(404).json({ error: 'Choose one of your live roles.' });
    if (job.rows[0].applied) return res.status(409).json({ error: 'They have already applied for that role.' });

    const { rowCount } = await query(
      'INSERT INTO invites (job_id, candidate_id) VALUES ($1, $2) ON CONFLICT (job_id, candidate_id) DO NOTHING',
      [jobId, candidate.id]
    );
    if (!rowCount) return res.status(409).json({ error: 'You have already invited them to that role.' });
    pushTo(candidate.id, 'invited');
    res.status(201).json({ success: true });
  })
);

// GET /api/employer/jobs — own roles + cap status
router.get(
  '/jobs',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT j.*, c.name AS category_name,
              (SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id) AS application_count,
              CASE
                WHEN j.status <> 'active'  THEN 'closed'
                WHEN j.expires_at <= now() THEN 'expired'
                ELSE 'live'
              END AS lifecycle,
              GREATEST(0, EXTRACT(DAY FROM (j.expires_at - now()))::int) AS days_left
         FROM jobs j
         LEFT JOIN categories c ON j.category_id = c.id
        WHERE j.employer_id = $1
        ORDER BY j.created_at DESC`,
      [req.user.id]
    );
    const { cap, active_count, free_listings_used, paid_listing_credits, free_remaining } =
      await capStatus(req.user.id);
    res.json({
      jobs: rows,
      job_listing_cap: cap,
      active_count,
      free_listings_used,
      paid_listing_credits,
      free_remaining,
      listing_price_gbp: 4.99,
      listing_days: LISTING_DAYS,
    });
  })
);

// POST /api/employer/credits/checkout — create a £4.99 Stripe Checkout session
router.post(
  '/credits/checkout',
  asyncRoute(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) {
      return res.status(503).json({
        error: 'Stripe is not configured yet. Add STRIPE_SECRET_KEY to jobjob-api/.env.',
      });
    }

    const returnUrl = req.body?.return_url || 'jobjob://stripe-return';
    const sep = returnUrl.includes('?') ? '&' : '?';

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            unit_amount: 499,
            product_data: {
              name: 'JOBJOB Job Listing Credit',
              description: `Publish 1 job role on JOBJOB for ${LISTING_DAYS} days`,
            },
          },
          quantity: 1,
        },
      ],
      metadata: { user_id: String(req.user.id) },
      success_url: `${returnUrl}${sep}stripe_status=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnUrl}${sep}stripe_status=cancel`,
    });

    res.json({ url: session.url, sessionId: session.id });
  })
);

// POST /api/employer/credits/verify — verify Stripe Checkout payment and credit 1 listing
router.post(
  '/credits/verify',
  asyncRoute(async (req, res) => {
    const stripe = getStripe();
    if (!stripe) {
      return res.status(503).json({
        error: 'Stripe is not configured yet. Add STRIPE_SECRET_KEY to jobjob-api/.env.',
      });
    }

    const { session_id } = req.body || {};
    if (!session_id) return res.status(400).json({ error: 'session_id is required.' });

    const session = await stripe.checkout.sessions.retrieve(session_id);
    if (session.payment_status !== 'paid') {
      return res.status(402).json({ error: 'Payment not completed.' });
    }
    if (session.metadata?.user_id !== String(req.user.id)) {
      return res.status(403).json({ error: 'Session does not belong to this account.' });
    }

    // Idempotent: only credit once per session_id. Together, so a payment is
    // never recorded without its credit.
    const credited = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO stripe_payments (session_id, user_id, amount_pence, status)
         VALUES ($1, $2, $3, 'paid')
         ON CONFLICT (session_id) DO NOTHING
         RETURNING session_id`,
        [session.id, req.user.id, session.amount_total || 499]
      );
      if (!inserted.rows.length) return false;
      await client.query(
        'UPDATE users SET paid_listing_credits = paid_listing_credits + 1 WHERE id = $1',
        [req.user.id]
      );
      return true;
    });

    const { rows } = await query('SELECT paid_listing_credits FROM users WHERE id = $1', [
      req.user.id,
    ]);
    res.json({
      paid_listing_credits: rows[0]?.paid_listing_credits ?? 0,
      credited,
    });
  })
);

// PATCH /api/employer/jobs/:id/status — toggle active/closed (re-checks cap on re-open)
router.patch(
  '/jobs/:id/status',
  asyncRoute(async (req, res) => {
    const { status } = req.body;
    if (!['active', 'closed'].includes(status)) {
      return res.status(400).json({ error: "status must be 'active' or 'closed'." });
    }

    const owned = await query(
      'SELECT id, status, expires_at, taken_down FROM jobs WHERE id = $1 AND employer_id = $2',
      [req.params.id, req.user.id]
    );
    if (!owned.rows.length) return res.status(404).json({ error: 'Role not found.' });
    if (owned.rows[0].taken_down && status === 'active') return res.status(403).json(TAKEN_DOWN);
    if (owned.rows[0].status === status) return res.json(owned.rows[0]);

    const stale = new Date(owned.rows[0].expires_at).getTime() <= Date.now();

    // Re-opening inside the listing's paid-for 30 days costs nothing: the run
    // was already bought. There is no concurrency limit under the credit
    // model, so nothing else to check. A role whose 30 days have run out is
    // a new run and must go through /repost, which charges for it.
    if (status === 'active' && stale) {
      return res.status(409).json({
        error: 'That listing has run its 30 days. Repost it to start a new run.',
        code: 'EXPIRED_NEEDS_REPOST',
      });
    }

    const { rows } = await query(
      'UPDATE jobs SET status = $1 WHERE id = $2 AND employer_id = $3 RETURNING *',
      [status, req.params.id, req.user.id]
    );
    cache.clear();
    res.json(rows[0]);
  })
);

// POST /api/employer/jobs/:id/repost — give a role another full run
router.post(
  '/jobs/:id/repost',
  asyncRoute(async (req, res) => {
    const owned = await query(
      `SELECT j.id, j.taken_down, ${liveClause('j')} AS is_live
         FROM jobs j WHERE j.id = $1 AND j.employer_id = $2`,
      [req.params.id, req.user.id]
    );
    if (!owned.rows.length) return res.status(404).json({ error: 'Role not found.' });

    if (owned.rows[0].taken_down) return res.status(403).json(TAKEN_DOWN);

    // A repost starts a fresh 30-day run, so it costs exactly what publishing
    // costs: a free listing while any remain, otherwise a paid credit. A role
    // still inside its current run is simply being extended early and is not
    // charged twice.
    let charge = null;
    if (!owned.rows[0].is_live) {
      const { cap, free_remaining, paid_listing_credits, free_listings_used } = await capStatus(
        req.user.id
      );
      if (free_remaining <= 0 && paid_listing_credits <= 0) {
        return res.status(402).json({
          error: `You have used your ${cap} free listings. Purchase a listing credit (£${LISTING_PRICE_GBP.toFixed(
            2
          )}) to repost this role.`,
          code: 'PAYMENT_REQUIRED',
          price_gbp: LISTING_PRICE_GBP,
          cap,
          free_listings_used,
          paid_listing_credits,
        });
      }

      charge =
        free_remaining > 0
          ? 'UPDATE users SET free_listings_used = free_listings_used + 1 WHERE id = $1'
          : 'UPDATE users SET paid_listing_credits = GREATEST(0, paid_listing_credits - 1) WHERE id = $1';
    }

    // Together, so a failure cannot use up a listing without reposting the role.
    const { rows } = await withTransaction(async (client) => {
      if (charge) await client.query(charge, [req.user.id]);
      return client.query(
        `UPDATE jobs
            SET status      = 'active',
                expires_at  = ${freshExpiry()},
                reposted_at = now()
          WHERE id = $1 AND employer_id = $2
        RETURNING *`,
        [req.params.id, req.user.id]
      );
    });
    cache.clear();
    res.json({ ...rows[0], listing_days: LISTING_DAYS });
  })
);

// DELETE /api/employer/jobs/:id
router.delete(
  '/jobs/:id',
  asyncRoute(async (req, res) => {
    const { rowCount } = await query('DELETE FROM jobs WHERE id = $1 AND employer_id = $2', [
      req.params.id,
      req.user.id,
    ]);
    if (!rowCount) return res.status(404).json({ error: 'Role not found.' });
    cache.clear();
    res.json({ success: true });
  })
);

/**
 * An applicant's contact details, null until the employer needs them: the phone
 * number once the candidate accepts a phone interview, and both once hired.
 * Never for an employer the candidate has blocked.
 */
const sharedWhen = (condition, column) =>
  `CASE WHEN (${condition}) AND NOT ${hasBlocked('u.id', 'j.employer_id')} THEN ${column} END`;
const EMAIL = sharedWhen("a.status = 'hired'", 'u.email');
const PHONE = sharedWhen(
  `a.status = 'hired' OR (a.status = 'interview' AND EXISTS (
     SELECT 1 FROM interviews iv WHERE iv.application_id = a.id AND iv.mode = 'phone' AND iv.state = 'accepted'))`,
  'c.phone'
);

// GET /api/employer/jobs/:id/applications — applicants for one role, with their CV
router.get(
  '/jobs/:id/applications',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT a.id        AS id,
              a.status    AS status,
              a.applied_at,
              u.id        AS candidate_id,
              u.full_name AS candidate_name,
              ${EMAIL} AS candidate_email,
              json_build_object(
                'phone', ${PHONE},
                'location', c.location,
                'summary', c.summary,
                'experience', COALESCE(c.experience, '[]'::jsonb),
                'education', COALESCE(c.education, '[]'::jsonb),
                'skills', COALESCE(to_jsonb(c.skills), '[]'::jsonb)
              ) AS cv
         FROM applications a
         JOIN jobs  j ON a.job_id = j.id
         JOIN users u ON a.candidate_id = u.id
         LEFT JOIN cvs c ON c.candidate_id = u.id
        WHERE j.id = $1 AND j.employer_id = $2
        ORDER BY a.applied_at DESC`,
      [req.params.id, req.user.id]
    );
    res.json(rows);
  })
);

/** An applicant with their CV. $1 is always the employer who owns the role. */
const APPLICANT_COLS = `
  a.id AS application_id, a.status AS application_status, a.applied_at,
  j.id AS job_id, j.title AS job_title,
  u.id AS candidate_id, u.full_name AS candidate_name,
  ${EMAIL} AS candidate_email, ${PHONE} AS phone,
  c.location, c.summary, c.experience, c.education, c.skills, c.updated_at AS cv_updated_at`;

const APPLICANTS = `
  FROM applications a
  JOIN jobs  j ON a.job_id = j.id
  JOIN users u ON a.candidate_id = u.id
  LEFT JOIN cvs c ON c.candidate_id = u.id
 WHERE j.employer_id = $1`;

// GET /api/employer/submit-box — every applicant with their full CV
router.get(
  '/submit-box',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT ${APPLICANT_COLS} ${APPLICANTS} ORDER BY a.applied_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  })
);

/** Takes a step in the journey and notifies the candidate. Null if it is not this employer's. */
async function take(req, to, interview) {
  const target = { applicationId: req.params.id, employerId: req.user.id, to, interview };
  if (!isUuid(target.applicationId)) return null;
  const out = await withTransaction((client) => advance(client, target));
  if (out?.notify) pushTo(out.notify, to, target.applicationId);
  return out;
}

// GET /api/employer/applications/:id — one applicant with their full CV.
// Opening it is what marks a new application as reviewed.
router.get(
  '/applications/:id',
  asyncRoute(async (req, res) => {
    if (!(await take(req, 'reviewed'))) return res.status(404).json({ error: 'Application not found.' });
    const { rows } = await query(
      `SELECT ${APPLICANT_COLS}, ${JOURNEY_COLS}, ${blockState('$1', 'u.id')} AS blocked ${APPLICANTS} AND a.id = $2`,
      [req.user.id, req.params.id]
    );
    res.json(rows[0]);
  })
);

/** Takes a step and answers the request. */
async function step(req, res, to, interview) {
  const out = await take(req, to, interview);
  if (!out) return res.status(404).json({ error: 'Application not found.' });
  if (out.blocked) return res.status(403).json(BLOCKED);
  if (out.status !== to) {
    return res.status(409).json({ error: 'This application has already moved on. Refresh to see where it is.' });
  }
  res.json({ id: req.params.id, status: out.status });
}

// PATCH /api/employer/applications/:id/status — the candidate is told in their inbox
router.patch(
  '/applications/:id/status',
  asyncRoute(async (req, res) => {
    const { status } = req.body;
    if (!['reviewed', 'shortlisted', 'hired', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid application status.' });
    }
    await step(req, res, status);
  })
);

// POST /api/employer/applications/:id/interviews — { starts_at, mode, place, note }.
// Sending another replaces the last one.
router.post(
  '/applications/:id/interviews',
  asyncRoute(async (req, res) => {
    const { error, interview } = readInterview(req.body);
    if (error) return res.status(400).json({ error });
    await step(req, res, 'interview', interview);
  })
);

module.exports = router;
