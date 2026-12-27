const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute, isUuid } = require('../utils/validate');
const { openInvites } = require('../utils/invites');

const router = express.Router();
router.use(authenticate(['candidate']));

// GET /api/invites — roles this candidate has been invited to; marks them seen
router.get(
  '/',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT i.id, i.job_id, i.created_at, j.title AS job_title, j.location, j.salary_range,
              COALESCE(u.company_name, u.full_name) AS company_name
         ${openInvites('$1')}
        ORDER BY i.created_at DESC LIMIT 100`,
      [req.user.id]
    );
    await query('UPDATE invites SET seen_at = now() WHERE candidate_id = $1 AND seen_at IS NULL', [req.user.id]);
    res.json(rows);
  })
);

// POST /api/invites/:id/dismiss — "not interested"
router.post(
  '/:id/dismiss',
  asyncRoute(async (req, res) => {
    const { rowCount } = isUuid(req.params.id)
      ? await query('UPDATE invites SET dismissed_at = now() WHERE id = $1 AND candidate_id = $2', [
          req.params.id,
          req.user.id,
        ])
      : { rowCount: 0 };
    if (!rowCount) return res.status(404).json({ error: 'Invite not found.' });
    res.json({ success: true });
  })
);

module.exports = router;
