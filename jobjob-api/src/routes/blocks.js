const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute, isUuid } = require('../utils/validate');
const { findThread } = require('../utils/threads');

const router = express.Router();
router.use(authenticate(['candidate', 'employer']));

// GET /api/blocks — people this user has blocked
router.get(
  '/',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT u.id, CASE WHEN u.role = 'employer' THEN COALESCE(u.company_name, u.full_name) ELSE u.full_name END AS name,
              b.created_at
         FROM blocks b JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = $1 ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  })
);

// POST /api/blocks — { application_id }: blocks the other person in that conversation
router.post(
  '/',
  asyncRoute(async (req, res) => {
    const thread = await findThread(req.user.id, req.body.application_id);
    if (!thread) return res.status(404).json({ error: 'Conversation not found.' });
    await query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
      req.user.id,
      thread.with_id,
    ]);
    res.status(201).json({ success: true });
  })
);

// DELETE /api/blocks/:userId — unblock
router.delete(
  '/:userId',
  asyncRoute(async (req, res) => {
    if (isUuid(req.params.userId)) {
      await query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [req.user.id, req.params.userId]);
    }
    res.json({ success: true });
  })
);

module.exports = router;
