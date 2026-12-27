const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute, str } = require('../utils/validate');
const { findThread } = require('../utils/threads');

const router = express.Router();
router.use(authenticate(['candidate', 'employer']));

const REASONS = ['scam', 'abuse', 'spam', 'fake', 'other'];
const KEEP_MESSAGES = 50;

// POST /api/reports — { application_id, reason, note }: reports the other
// person in that conversation. Admins see it, with a copy of recent messages.
router.post(
  '/',
  asyncRoute(async (req, res) => {
    const { application_id: applicationId, reason } = req.body;
    if (!REASONS.includes(reason)) return res.status(400).json({ error: 'Choose a reason.' });
    const note = str(req.body.note, 1000);
    if (req.body.note && String(req.body.note).trim() && !note) {
      return res.status(400).json({ error: 'Details can be up to 1000 characters.' });
    }
    if (reason === 'other' && !note) return res.status(400).json({ error: 'Tell us what happened.' });

    const thread = await findThread(req.user.id, applicationId);
    if (!thread) return res.status(404).json({ error: 'Conversation not found.' });

    const { rowCount } = await query(
      `INSERT INTO reports (reporter_id, reported_id, application_id, job_title, reason, note, messages)
       VALUES ($1, $2, $3, $4, $5, $6,
         COALESCE((SELECT jsonb_agg(jsonb_build_object(
                            'from', CASE WHEN m.sender_id = $1 THEN 'reporter' ELSE 'reported' END,
                            'body', m.body, 'kind', m.kind, 'created_at', m.created_at) ORDER BY m.created_at)
                     FROM (SELECT * FROM messages WHERE application_id = $3
                            ORDER BY created_at DESC LIMIT ${KEEP_MESSAGES}) m), '[]'::jsonb))
       ON CONFLICT (reporter_id, reported_id) WHERE closed_at IS NULL DO NOTHING`,
      [req.user.id, thread.with_id, thread.application_id, thread.job_title, reason, note]
    );
    if (!rowCount) {
      return res.status(409).json({ error: 'You have already reported them. Our team is looking into it.' });
    }
    res.status(201).json({ success: true });
  })
);

module.exports = router;
