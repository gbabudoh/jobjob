const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const { query } = require('../db');
const cache = require('../utils/cache');
const { requireAdmin } = require('../middleware/auth');
const { audit } = require('../utils/audit');
const { asyncRoute, isEmail, isUuid } = require('../utils/validate');
const { newCode, hashCode, RESET_HOURS, MAX_ATTEMPTS } = require('../utils/resetCode');

const router = express.Router();

// ---------------------------------------------------------------
// Uploads (sponsorship creatives)
// ---------------------------------------------------------------
const uploadDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];

const upload = multer({
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    ALLOWED.includes(file.mimetype)
      ? cb(null, true)
      : cb(new Error('Banner must be a PNG, JPEG or WebP image.')),
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().slice(0, 10) || '.png';
      cb(null, `banner-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
    },
  }),
});

const baseUrl = (req) =>
  (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

// Shared helpers -------------------------------------------------
const paging = (req) => ({
  limit: Math.min(Math.max(Number(req.query.limit) || 25, 1), 200),
  offset: Math.max(Number(req.query.offset) || 0, 0),
});

const ADMIN_COLS =
  'id, email, role, full_name, company_name, job_listing_cap, status, suspended_at, suspension_reason, last_login_at, created_at';

// ===============================================================
// AUTH — admins sign in with email + password, like everyone else
// ===============================================================
router.post(
  '/auth/login',
  asyncRoute(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const { rows } = await query(
      `SELECT ${ADMIN_COLS}, password_hash FROM users WHERE email = $1`,
      [String(email).trim().toLowerCase()]
    );
    const user = rows[0];
    const ok = user && (await bcrypt.compare(password, user.password_hash));

    // Same message either way: never reveal which admin emails exist.
    if (!ok || user.role !== 'admin') {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'This admin account has been suspended.' });
    }

    delete user.password_hash;
    const token = jwt.sign({ id: user.id, role: 'admin' }, process.env.JWT_SECRET, {
      expiresIn: '12h', // back-office sessions are deliberately short
    });

    query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]).catch(() => {});
    req.user = user;
    audit(req, { action: 'admin.login' });

    res.json({ token, user });
  })
);

// Everything past this point requires an active admin session.
router.use(requireAdmin);

// Removing a job, suspending someone or pausing a banner must show at once.
router.use((req, res, next) => {
  if (req.method !== 'GET') {
    const json = res.json.bind(res);
    res.json = (body) => {
      cache.clear();
      return json(body);
    };
  }
  next();
});

router.get(
  '/auth/me',
  asyncRoute(async (req, res) => {
    const { rows } = await query(`SELECT ${ADMIN_COLS} FROM users WHERE id = $1`, [req.user.id]);
    res.json({ user: rows[0] });
  })
);

// ===============================================================
// OVERVIEW — the dashboard landing numbers
// ===============================================================
const RANGES = [7, 30, 90];
const week = (col) => `${col} > now() - INTERVAL '7 days'`;
const weekBefore = (col) =>
  `${col} > now() - INTERVAL '14 days' AND ${col} <= now() - INTERVAL '7 days'`;
const ukDay = (col) => `(${col} AT TIME ZONE 'Europe/London')::date`;

router.get(
  '/overview',
  asyncRoute(async (req, res) => {
    const days = RANGES.includes(Number(req.query.days)) ? Number(req.query.days) : 30;

    const totals = await query(`
      SELECT u.*, j.*, a.*, s.*, r.*, p.*,
             (SELECT COUNT(*)::int FROM cvs) AS cvs
        FROM (SELECT
                COUNT(*) FILTER (WHERE role = 'candidate')::int AS candidates,
                COUNT(*) FILTER (WHERE role = 'candidate' AND ${week('created_at')})::int AS candidates_7d,
                COUNT(*) FILTER (WHERE role = 'candidate' AND ${weekBefore('created_at')})::int AS candidates_prev,
                COUNT(*) FILTER (WHERE role = 'employer')::int AS employers,
                COUNT(*) FILTER (WHERE role = 'employer' AND ${week('created_at')})::int AS employers_7d,
                COUNT(*) FILTER (WHERE role = 'employer' AND ${weekBefore('created_at')})::int AS employers_prev,
                COUNT(*) FILTER (WHERE role = 'admin')::int AS admins,
                COUNT(*) FILTER (WHERE status = 'suspended' AND role = 'candidate')::int AS suspended_candidates,
                COUNT(*) FILTER (WHERE status = 'suspended' AND role = 'employer')::int AS suspended_employers,
                COUNT(*) FILTER (WHERE status = 'suspended' AND role = 'admin')::int AS suspended_admins
                FROM users) u,
             (SELECT
                COUNT(*) FILTER (WHERE status = 'active' AND expires_at > now())::int AS active_jobs,
                COUNT(DISTINCT employer_id) FILTER (WHERE status = 'active' AND expires_at > now())::int AS employers_hiring,
                COUNT(*) FILTER (WHERE status = 'active' AND expires_at <= now())::int AS expired_jobs,
                COUNT(*) FILTER (WHERE status = 'closed')::int AS closed_jobs,
                COUNT(*) FILTER (WHERE ${week('created_at')})::int AS jobs_7d,
                COUNT(*) FILTER (WHERE ${weekBefore('created_at')})::int AS jobs_prev
                FROM jobs) j,
             (SELECT
                COUNT(*)::int AS applications,
                COUNT(*) FILTER (WHERE ${week('applied_at')})::int AS applications_7d,
                COUNT(*) FILTER (WHERE ${weekBefore('applied_at')})::int AS applications_prev
                FROM applications) a,
             (SELECT
                COUNT(*) FILTER (WHERE is_active AND now() BETWEEN start_date AND end_date)::int AS live_campaigns,
                COALESCE(SUM(impressions), 0)::bigint AS impressions,
                COALESCE(SUM(clicks), 0)::bigint AS clicks
                FROM sponsorships) s,
             (SELECT COUNT(*)::int AS open_reports FROM reports WHERE closed_at IS NULL) r,
             (SELECT COUNT(*)::int AS resets_waiting FROM password_resets WHERE code_hash IS NULL) p
    `);

    // One row per UK calendar day, quiet days included.
    const series = await query(
      `WITH today AS (SELECT ${ukDay('now()')} AS d),
       events AS (
         SELECT ${ukDay('created_at')} AS d, 'signup' AS kind FROM users
          WHERE role <> 'admin' AND created_at > now() - make_interval(days => $1::int + 1)
         UNION ALL
         SELECT ${ukDay('created_at')}, 'job' FROM jobs
          WHERE created_at > now() - make_interval(days => $1::int + 1)
         UNION ALL
         SELECT ${ukDay('applied_at')}, 'application' FROM applications
          WHERE applied_at > now() - make_interval(days => $1::int + 1)
       )
       SELECT to_char(g.day, 'YYYY-MM-DD') AS day,
              COUNT(*) FILTER (WHERE e.kind = 'signup')::int      AS signups,
              COUNT(*) FILTER (WHERE e.kind = 'job')::int         AS jobs,
              COUNT(*) FILTER (WHERE e.kind = 'application')::int AS applications
         FROM today
        CROSS JOIN LATERAL generate_series(today.d - ($1::int - 1), today.d, INTERVAL '1 day') AS g(day)
         LEFT JOIN events e ON e.d = g.day::date
        GROUP BY g.day ORDER BY g.day`,
      [days]
    );

    const stages = await query('SELECT status, COUNT(*)::int AS n FROM applications GROUP BY status');

    const recent = await query(`
      SELECT * FROM (
        (SELECT 'signup' AS kind, id AS user_id, NULL::uuid AS job_id, role,
                full_name AS who, company_name AS company, NULL AS job_title, created_at AS at
           FROM users WHERE role <> 'admin' ORDER BY created_at DESC LIMIT 8)
        UNION ALL
        (SELECT 'job', u.id, j.id, u.role, u.full_name, u.company_name, j.title, j.created_at
           FROM jobs j JOIN users u ON u.id = j.employer_id ORDER BY j.created_at DESC LIMIT 8)
        UNION ALL
        (SELECT 'application', c.id, j.id, c.role, c.full_name, e.company_name, j.title, a.applied_at
           FROM applications a
           JOIN users c ON c.id = a.candidate_id
           JOIN jobs j  ON j.id = a.job_id
           JOIN users e ON e.id = j.employer_id ORDER BY a.applied_at DESC LIMIT 8)
      ) x ORDER BY at DESC LIMIT 8
    `);

    res.json({
      totals: totals.rows[0],
      days,
      series: series.rows,
      stages: Object.fromEntries(stages.rows.map((s) => [s.status, s.n])),
      recent: recent.rows,
    });
  })
);

// ===============================================================
// SEARCH — any person or job, from the top bar
// ===============================================================
router.get(
  '/search',
  asyncRoute(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return res.json({ people: [], jobs: [] });

    // % and _ are ordinary characters here, not wildcards.
    const like = [`%${q.replace(/[\\%_]/g, '\\$&')}%`];
    const people = await query(
      `SELECT id, full_name, email, role, company_name, status FROM users
        WHERE full_name ILIKE $1 OR email ILIKE $1 OR company_name ILIKE $1
        ORDER BY created_at DESC LIMIT 6`,
      like
    );
    const jobs = await query(
      `SELECT j.id, j.title, j.location, COALESCE(u.company_name, u.full_name) AS company
         FROM jobs j JOIN users u ON u.id = j.employer_id
        WHERE j.title ILIKE $1 OR j.location ILIKE $1 OR u.company_name ILIKE $1
        ORDER BY j.created_at DESC LIMIT 6`,
      like
    );
    res.json({ people: people.rows, jobs: jobs.rows });
  })
);

// ===============================================================
// USERS — candidates, employers and admins
// ===============================================================
router.get(
  '/users',
  asyncRoute(async (req, res) => {
    const { role, status, search } = req.query;
    const { limit, offset } = paging(req);

    const params = [];
    const where = [];

    if (['candidate', 'employer', 'admin'].includes(role)) {
      params.push(role);
      where.push(`u.role = $${params.length}`);
    }
    if (['active', 'suspended'].includes(status)) {
      params.push(status);
      where.push(`u.status = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      const p = `$${params.length}`;
      where.push(`(u.full_name ILIKE ${p} OR u.email ILIKE ${p} OR u.company_name ILIKE ${p})`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = await query(`SELECT COUNT(*)::int n FROM users u ${clause}`, params);

    params.push(limit, offset);
    const { rows } = await query(
      `SELECT u.id, u.email, u.role, u.full_name, u.company_name, u.job_listing_cap,
              u.status, u.last_login_at, u.created_at,
              (SELECT COUNT(*)::int FROM jobs j WHERE j.employer_id = u.id)             AS jobs_posted,
              (SELECT COUNT(*)::int FROM applications a WHERE a.candidate_id = u.id)    AS applications_sent,
              EXISTS (SELECT 1 FROM cvs c WHERE c.candidate_id = u.id)                  AS has_cv
         FROM users u
         ${clause}
        ORDER BY u.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({ rows, total: total.rows[0].n, limit, offset });
  })
);

router.get(
  '/users/:id',
  asyncRoute(async (req, res) => {
    const user = await query(`SELECT ${ADMIN_COLS} FROM users WHERE id = $1`, [req.params.id]);
    if (!user.rows[0]) return res.status(404).json({ error: 'User not found.' });

    const cv = await query('SELECT * FROM cvs WHERE candidate_id = $1', [req.params.id]);
    const jobs = await query(
      `SELECT j.id, j.title, j.location, j.status, j.created_at, j.taken_down,
              CASE WHEN j.status = 'active' AND j.expires_at <= now() THEN 'expired' END AS lifecycle,
              (SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id) AS application_count
         FROM jobs j WHERE j.employer_id = $1 ORDER BY j.created_at DESC`,
      [req.params.id]
    );
    const applications = await query(
      `SELECT a.id, a.status, a.applied_at, j.title AS job_title, e.company_name
         FROM applications a
         JOIN jobs j  ON a.job_id = j.id
         JOIN users e ON j.employer_id = e.id
        WHERE a.candidate_id = $1 ORDER BY a.applied_at DESC`,
      [req.params.id]
    );

    res.json({
      user: user.rows[0],
      cv: cv.rows[0] || null,
      jobs: jobs.rows,
      applications: applications.rows,
    });
  })
);

router.patch(
  '/users/:id',
  asyncRoute(async (req, res) => {
    const { status, suspension_reason, job_listing_cap } = req.body;

    const target = await query('SELECT id, email, role, full_name, status FROM users WHERE id = $1', [
      req.params.id,
    ]);
    if (!target.rows[0]) return res.status(404).json({ error: 'User not found.' });
    const t = target.rows[0];

    const sets = [];
    const params = [];
    const actions = [];

    if (status && ['active', 'suspended'].includes(status) && status !== t.status) {
      if (t.id === req.user.id) {
        return res.status(400).json({ error: 'You cannot suspend your own account.' });
      }
      params.push(status);
      sets.push(`status = $${params.length}`);

      if (status === 'suspended') {
        sets.push('suspended_at = NOW()');
        params.push(suspension_reason || null);
        sets.push(`suspension_reason = $${params.length}`);
        actions.push({ action: 'user.suspend', detail: suspension_reason || 'No reason given' });
      } else {
        sets.push('suspended_at = NULL', 'suspension_reason = NULL');
        actions.push({ action: 'user.reinstate', detail: null });
      }
    }

    if (job_listing_cap !== undefined) {
      const cap = Number(job_listing_cap);
      if (!Number.isInteger(cap) || cap < 0 || cap > 1000) {
        return res.status(400).json({ error: 'Listing cap must be a whole number between 0 and 1000.' });
      }
      params.push(cap);
      sets.push(`job_listing_cap = $${params.length}`);
      actions.push({ action: 'user.cap_change', detail: `Listing cap set to ${cap}` });
    }

    if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });

    params.push(req.params.id);
    const { rows } = await query(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${ADMIN_COLS}`,
      params
    );

    actions.forEach((a) =>
      audit(req, {
        action: a.action,
        targetType: 'user',
        targetId: t.id,
        targetLabel: `${t.full_name} <${t.email}>`,
        detail: a.detail,
      })
    );

    res.json(rows[0]);
  })
);

router.delete(
  '/users/:id',
  asyncRoute(async (req, res) => {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account here.' });
    }
    const { rows } = await query(
      'DELETE FROM users WHERE id = $1 RETURNING email, full_name, role',
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found.' });

    audit(req, {
      action: 'user.delete',
      targetType: 'user',
      targetId: req.params.id,
      targetLabel: `${rows[0].full_name} <${rows[0].email}>`,
      detail: `Role: ${rows[0].role}. All linked data cascaded.`,
    });
    res.json({ success: true });
  })
);

// Create a new admin
router.post(
  '/admins',
  asyncRoute(async (req, res) => {
    const { email, password, full_name } = req.body;

    if (!isEmail(email)) return res.status(400).json({ error: 'A valid email is required.' });
    if (typeof password !== 'string' || password.length < 10) {
      return res.status(400).json({ error: 'Admin passwords must be at least 10 characters.' });
    }
    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({ error: 'Full name is required.' });
    }

    try {
      const hash = await bcrypt.hash(password, 12);
      const { rows } = await query(
        `INSERT INTO users (email, password_hash, role, full_name)
         VALUES ($1, $2, 'admin', $3) RETURNING ${ADMIN_COLS}`,
        [String(email).trim().toLowerCase(), hash, String(full_name).trim()]
      );
      audit(req, {
        action: 'admin.create',
        targetType: 'user',
        targetId: rows[0].id,
        targetLabel: `${rows[0].full_name} <${rows[0].email}>`,
      });
      res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'That email is already registered.' });
      }
      throw err;
    }
  })
);

// ===============================================================
// JOBS — moderation
// ===============================================================
router.get(
  '/jobs',
  asyncRoute(async (req, res) => {
    const { status, search } = req.query;
    const { limit, offset } = paging(req);

    const params = [];
    const where = [];

    if (isUuid(req.query.id)) {
      params.push(req.query.id);
      where.push(`j.id = $${params.length}`);
    }
    if (status === 'expired') {
      where.push("j.status = 'active' AND j.expires_at <= now()");
    } else if (status === 'active') {
      where.push("j.status = 'active' AND j.expires_at > now()");
    } else if (status === 'closed') {
      where.push("j.status = 'closed'");
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      const p = `$${params.length}`;
      where.push(`(j.title ILIKE ${p} OR j.location ILIKE ${p} OR u.company_name ILIKE ${p})`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = await query(
      `SELECT COUNT(*)::int n FROM jobs j JOIN users u ON j.employer_id = u.id ${clause}`,
      params
    );

    params.push(limit, offset);
    const { rows } = await query(
      `SELECT j.id, j.title, j.location, j.salary_range, j.status, j.created_at,
              j.description, j.contact_email, j.contact_phone,
              j.expires_at, j.reposted_at, j.taken_down,
              CASE
                WHEN j.status <> 'active'  THEN 'closed'
                WHEN j.expires_at <= now() THEN 'expired'
                ELSE 'live'
              END AS lifecycle,
              u.id AS employer_id, u.company_name, u.full_name AS employer_name, u.email AS employer_email,
              c.name AS category_name,
              (SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id) AS application_count
         FROM jobs j
         JOIN users u ON j.employer_id = u.id
         LEFT JOIN categories c ON j.category_id = c.id
         ${clause}
        ORDER BY j.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({ rows, total: total.rows[0].n, limit, offset });
  })
);

router.patch(
  '/jobs/:id/status',
  asyncRoute(async (req, res) => {
    const { status } = req.body;
    if (!['active', 'closed'].includes(status)) {
      return res.status(400).json({ error: "status must be 'active' or 'closed'." });
    }
    const { rows } = await query(
      'UPDATE jobs SET status = $1, taken_down = $3 WHERE id = $2 RETURNING id, title',
      [status, req.params.id, status === 'closed']
    );
    if (!rows[0]) return res.status(404).json({ error: 'Role not found.' });

    audit(req, {
      action: status === 'closed' ? 'job.force_close' : 'job.reopen',
      targetType: 'job',
      targetId: rows[0].id,
      targetLabel: rows[0].title,
    });
    res.json(rows[0]);
  })
);

router.delete(
  '/jobs/:id',
  asyncRoute(async (req, res) => {
    const { rows } = await query('DELETE FROM jobs WHERE id = $1 RETURNING id, title', [
      req.params.id,
    ]);
    if (!rows[0]) return res.status(404).json({ error: 'Role not found.' });

    audit(req, {
      action: 'job.delete',
      targetType: 'job',
      targetId: rows[0].id,
      targetLabel: rows[0].title,
    });
    res.json({ success: true });
  })
);

// ===============================================================
// APPLICATIONS — read-only, for support
// ===============================================================
const STAGES = ['pending', 'reviewed', 'shortlisted', 'interview', 'hired', 'rejected'];

router.get(
  '/applications',
  asyncRoute(async (req, res) => {
    const { search, status } = req.query;
    const { limit, offset } = paging(req);

    const params = [];
    const where = [];
    if (STAGES.includes(status)) {
      params.push(status);
      where.push(`a.status = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      const p = `$${params.length}`;
      where.push(`(c.full_name ILIKE ${p} OR c.email ILIKE ${p} OR j.title ILIKE ${p} OR e.company_name ILIKE ${p})`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const total = await query(
      `SELECT COUNT(*)::int n FROM applications a
         JOIN jobs j ON a.job_id = j.id
         JOIN users c ON a.candidate_id = c.id
         JOIN users e ON j.employer_id = e.id ${clause}`,
      params
    );

    params.push(limit, offset);
    const { rows } = await query(
      `SELECT a.id, a.status, a.applied_at,
              c.id AS candidate_id, c.full_name AS candidate_name, c.email AS candidate_email,
              j.id AS job_id, j.title AS job_title,
              e.id AS employer_id, e.company_name
         FROM applications a
         JOIN jobs  j ON a.job_id = j.id
         JOIN users c ON a.candidate_id = c.id
         JOIN users e ON j.employer_id = e.id
         ${clause}
        ORDER BY a.applied_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({ rows, total: total.rows[0].n, limit, offset });
  })
);

// ===============================================================
// SPONSORSHIPS — the revenue engine
// ===============================================================
router.get(
  '/sponsorships',
  asyncRoute(async (_req, res) => {
    const { rows } = await query(
      `SELECT *,
              CASE WHEN impressions > 0
                   THEN ROUND((clicks::numeric / impressions) * 100, 2)
                   ELSE 0 END AS ctr_percent,
              (is_active AND NOW() BETWEEN start_date AND end_date) AS is_live
         FROM sponsorships
        ORDER BY created_at DESC`
    );
    res.json(rows);
  })
);

router.post(
  '/sponsorships',
  upload.single('banner'),
  asyncRoute(async (req, res) => {
    const { sponsor_name, title, target_url, target_audience, start_date, end_date } = req.body;

    if (!req.file) return res.status(400).json({ error: 'A banner image is required.' });
    if (!sponsor_name || !title || !target_url || !start_date || !end_date) {
      return res
        .status(400)
        .json({ error: 'sponsor_name, title, target_url, start_date and end_date are required.' });
    }
    if (!['candidate', 'employer', 'both'].includes(target_audience)) {
      return res.status(400).json({ error: 'target_audience must be candidate, employer or both.' });
    }
    if (new Date(end_date) <= new Date(start_date)) {
      return res.status(400).json({ error: 'The end date must be after the start date.' });
    }

    const imageUrl = `${baseUrl(req)}/uploads/${req.file.filename}`;
    const { rows } = await query(
      `INSERT INTO sponsorships
         (sponsor_name, title, banner_image_url, target_url, target_audience, start_date, end_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [sponsor_name, title, imageUrl, target_url, target_audience, start_date, end_date]
    );

    audit(req, {
      action: 'sponsorship.create',
      targetType: 'sponsorship',
      targetId: rows[0].id,
      targetLabel: `${sponsor_name} — ${title}`,
    });
    res.status(201).json({ success: true, sponsorship: rows[0] });
  })
);

router.patch(
  '/sponsorships/:id',
  asyncRoute(async (req, res) => {
    const { is_active } = req.body;
    const { rows } = await query(
      'UPDATE sponsorships SET is_active = $1 WHERE id = $2 RETURNING id, sponsor_name, is_active',
      [Boolean(is_active), req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Campaign not found.' });

    audit(req, {
      action: rows[0].is_active ? 'sponsorship.resume' : 'sponsorship.pause',
      targetType: 'sponsorship',
      targetId: rows[0].id,
      targetLabel: rows[0].sponsor_name,
    });
    res.json(rows[0]);
  })
);

router.delete(
  '/sponsorships/:id',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      'DELETE FROM sponsorships WHERE id = $1 RETURNING id, sponsor_name, banner_image_url',
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Campaign not found.' });

    const file = path.basename(rows[0].banner_image_url || '');
    const onDisk = path.join(uploadDir, file);
    if (file && onDisk.startsWith(uploadDir) && fs.existsSync(onDisk)) fs.unlink(onDisk, () => {});

    audit(req, {
      action: 'sponsorship.delete',
      targetType: 'sponsorship',
      targetId: rows[0].id,
      targetLabel: rows[0].sponsor_name,
    });
    res.json({ success: true });
  })
);

// ===============================================================
// PASSWORD RESETS — users ask in the app, admins issue a one-time code
// ===============================================================
router.get(
  '/password-resets',
  asyncRoute(async (_req, res) => {
    const { rows } = await query(
      `SELECT u.id, u.full_name, u.email, u.role, r.requested_at, r.expires_at,
              CASE WHEN r.code_hash IS NULL THEN 'waiting'
                   WHEN r.expires_at <= now() OR r.attempts >= ${MAX_ATTEMPTS} THEN 'expired'
                   ELSE 'sent' END AS state
         FROM password_resets r JOIN users u ON u.id = r.user_id
        ORDER BY r.requested_at DESC LIMIT 200`
    );
    res.json(rows);
  })
);

// Returns the code once. Only its hash is kept, so it cannot be shown again.
router.post(
  '/password-resets/:userId/code',
  asyncRoute(async (req, res) => {
    const code = newCode();
    const { rows } = await query(
      `UPDATE password_resets r
          SET code_hash = $1, expires_at = now() + make_interval(hours => $2), attempts = 0
         FROM users u
        WHERE r.user_id = u.id AND u.id = $3 AND u.role <> 'admin'
      RETURNING u.id, u.email, u.full_name`,
      [hashCode(code), RESET_HOURS, req.params.userId]
    );
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'That request no longer exists.' });
    audit(req, { action: 'password.issue_code', targetType: 'user', targetId: user.id, targetLabel: user.email });
    res.json({ code, email: user.email, full_name: user.full_name, hours: RESET_HOURS });
  })
);

router.delete(
  '/password-resets/:userId',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `DELETE FROM password_resets r USING users u
        WHERE r.user_id = u.id AND u.id = $1 RETURNING u.id, u.email`,
      [req.params.userId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'That request no longer exists.' });
    audit(req, { action: 'password.dismiss', targetType: 'user', targetId: rows[0].id, targetLabel: rows[0].email });
    res.json({ success: true });
  })
);

// ===============================================================
// REPORTS — people reported from a conversation, and job listings
// ===============================================================
router.get(
  '/reports',
  asyncRoute(async (_req, res) => {
    const { rows } = await query(
      `SELECT r.id, r.reason, r.job_title, r.application_id IS NULL AND r.messages = '[]'::jsonb AS about_job, r.outcome, r.created_at, r.closed_at,
              a.full_name AS reporter_name, a.role AS reporter_role,
              b.full_name AS reported_name, b.company_name AS reported_company, b.role AS reported_role,
              b.status AS reported_status,
              (SELECT COUNT(*)::int FROM reports x WHERE x.reported_id = r.reported_id) AS times_reported
         FROM reports r
         JOIN users a ON a.id = r.reporter_id
         JOIN users b ON b.id = r.reported_id
        ORDER BY r.closed_at IS NOT NULL, r.created_at DESC LIMIT 200`
    );
    res.json(rows);
  })
);

router.get(
  '/reports/:id',
  asyncRoute(async (req, res) => {
    const { rows } = isUuid(req.params.id)
      ? await query(
          `SELECT r.*, a.full_name AS reporter_name, a.email AS reporter_email,
                  b.full_name AS reported_name, b.company_name AS reported_company, b.email AS reported_email,
                  b.role AS reported_role, b.status AS reported_status, j.status AS job_status
             FROM reports r
             JOIN users a ON a.id = r.reporter_id
             JOIN users b ON b.id = r.reported_id
             LEFT JOIN jobs j ON j.id = r.job_id
            WHERE r.id = $1`,
          [req.params.id]
        )
      : { rows: [] };
    if (!rows[0]) return res.status(404).json({ error: 'That report no longer exists.' });
    res.json(rows[0]);
  })
);

// Suspending the person is a separate call, PATCH /users/:id. So is taking
// their listing down, PATCH /jobs/:id/status.
router.patch(
  '/reports/:id',
  asyncRoute(async (req, res) => {
    const { outcome } = req.body;
    if (!['action', 'no_action'].includes(outcome)) {
      return res.status(400).json({ error: "outcome must be 'action' or 'no_action'." });
    }
    const { rows } = isUuid(req.params.id)
      ? await query(
          `UPDATE reports r SET outcome = $1, closed_at = now()
             FROM users u
            WHERE u.id = r.reported_id AND r.id = $2 AND r.closed_at IS NULL
        RETURNING r.id, r.reason, u.email, u.full_name`,
          [outcome, req.params.id]
        )
      : { rows: [] };
    if (!rows[0]) return res.status(404).json({ error: 'That report is already closed.' });
    audit(req, {
      action: 'report.close',
      targetType: 'report',
      targetId: rows[0].id,
      targetLabel: `${rows[0].full_name} <${rows[0].email}>`,
      detail: `${rows[0].reason}: ${outcome === 'action' ? 'action taken' : 'no action needed'}`,
    });
    res.json({ success: true });
  })
);

// ===============================================================
// AUDIT LOG
// ===============================================================
router.get(
  '/audit',
  asyncRoute(async (req, res) => {
    const { limit, offset } = paging(req);
    const total = await query('SELECT COUNT(*)::int n FROM admin_audit_log');
    const { rows } = await query(
      `SELECT id, admin_email, action, target_type, target_id, target_label, detail, created_at
         FROM admin_audit_log ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    res.json({ rows, total: total.rows[0].n, limit, offset });
  })
);

module.exports = router;
