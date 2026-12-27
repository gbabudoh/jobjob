const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute, isUuid, str } = require('../utils/validate');
const { findThread } = require('../utils/threads');

const router = express.Router();
router.use(authenticate(['candidate', 'employer']));

const REASONS = ['scam', 'abuse', 'spam', 'fake', 'other'];
const KEEP_MESSAGES = 50;

/** What is being reported, as { personId, jobId, applicationId }, or null if it is not theirs to report. */
async function findTarget(userId, { application_id: applicationId, job_id: jobId }) {
  if (applicationId) {
    const thread = await findThread(userId, applicationId);
    return thread && { personId: thread.with_id, jobId: thread.job_id, applicationId: thread.application_id };
  }
  if (!isUuid(jobId)) return null;
  const { rows } = await query('SELECT employer_id FROM jobs WHERE id = $1 AND employer_id <> $2', [jobId, userId]);
  return rows[0] ? { personId: rows[0].employer_id, jobId, applicationId: null } : null;
}

// POST /api/reports — { application_id or job_id, reason, note }: reports the
// other person in a conversation, or a listing and its employer. Admins see it
// with a copy of the listing and any recent messages.
router.post(
  '/',
  asyncRoute(async (req, res) => {
    const { reason } = req.body;
    if (!REASONS.includes(reason)) return res.status(400).json({ error: 'Choose a reason.' });
    const note = str(req.body.note, 1000);
    if (req.body.note && String(req.body.note).trim() && !note) {
      return res.status(400).json({ error: 'Details can be up to 1000 characters.' });
    }
    if (reason === 'other' && !note) return res.status(400).json({ error: 'Tell us what happened.' });

    const target = await findTarget(req.user.id, req.body);
    if (!target) return res.status(404).json({ error: 'This is no longer available to report.' });

    const { rowCount } = await query(
      `INSERT INTO reports (reporter_id, reported_id, application_id, job_id, reason, note, job_title, job, messages)
       SELECT $1::uuid, $2::uuid, $3::uuid, j.id, $5, $6, j.title,
         jsonb_build_object('title', j.title, 'location', j.location, 'salary_range', j.salary_range,
                            'description', j.description),
         COALESCE((SELECT jsonb_agg(jsonb_build_object(
                            'from', CASE WHEN m.sender_id = $1 THEN 'reporter' ELSE 'reported' END,
                            'body', m.body, 'kind', m.kind, 'created_at', m.created_at) ORDER BY m.created_at)
                     FROM (SELECT * FROM messages WHERE application_id = $3
                            ORDER BY created_at DESC LIMIT ${KEEP_MESSAGES}) m), '[]'::jsonb)
         FROM jobs j WHERE j.id = $4
       ON CONFLICT (reporter_id, reported_id) WHERE closed_at IS NULL DO NOTHING`,
      [req.user.id, target.personId, target.applicationId, target.jobId, reason, note]
    );
    if (!rowCount) {
      return res.status(409).json({ error: 'You have already reported them. Our team is looking into it.' });
    }
    res.status(201).json({ success: true });
  })
);

module.exports = router;
