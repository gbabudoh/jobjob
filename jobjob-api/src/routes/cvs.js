const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute } = require('../utils/validate');
const { JOURNEY_COLS } = require('../utils/journey');

const router = express.Router();

const asArray = (v) => (Array.isArray(v) ? v : []);

// GET /api/cv — the signed-in candidate's CV (null if not built yet)
router.get(
  '/',
  authenticate(['candidate']),
  asyncRoute(async (req, res) => {
    const { rows } = await query('SELECT * FROM cvs WHERE candidate_id = $1', [req.user.id]);
    res.json(rows[0] || null);
  })
);

// POST /api/cv — create or update (one CV per candidate)
router.post(
  '/',
  authenticate(['candidate']),
  asyncRoute(async (req, res) => {
    const { phone, location, summary, experience, education, skills, is_searchable } = req.body;

    if (!location || String(location).trim().length === 0) {
      return res.status(400).json({ error: 'Location is required on your CV.' });
    }

    const { rows } = await query(
      `INSERT INTO cvs (candidate_id, phone, location, summary, experience, education, skills, is_searchable, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, FALSE), NOW())
       ON CONFLICT (candidate_id) DO UPDATE SET
         phone      = EXCLUDED.phone,
         location   = EXCLUDED.location,
         summary    = EXCLUDED.summary,
         experience = EXCLUDED.experience,
         education  = EXCLUDED.education,
         skills     = EXCLUDED.skills,
         is_searchable = COALESCE($8, cvs.is_searchable),
         updated_at = NOW()
       RETURNING *`,
      [
        req.user.id,
        phone || null,
        String(location).trim(),
        summary || null,
        JSON.stringify(asArray(experience)),
        JSON.stringify(asArray(education)),
        asArray(skills).map((s) => String(s).trim()).filter(Boolean),
        // Left out means unchanged, so an older app cannot switch it on or off.
        typeof is_searchable === 'boolean' ? is_searchable : null,
      ]
    );
    res.json(rows[0]);
  })
);

// GET /api/cvs/applications — candidate's submitted job applications
router.get(
  '/applications',
  authenticate(['candidate']),
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT a.id, a.status, a.applied_at, ${JOURNEY_COLS},
              j.id AS job_id, j.title, j.location, j.salary_range, j.status AS job_status,
              u.company_name, c.name AS category_name
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         JOIN users u ON u.id = j.employer_id
         LEFT JOIN categories c ON c.id = j.category_id
        WHERE a.candidate_id = $1
        ORDER BY a.applied_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  })
);

module.exports = router;
