const express = require('express');
const { query } = require('../db');
const { authenticate } = require('../middleware/auth');
const { asyncRoute } = require('../utils/validate');
const { pushTo } = require('../utils/push');
const { openInvites } = require('../utils/invites');
const { THREADS, THREAD_COLS, findThread } = require('../utils/threads');
const { BLOCKED } = require('../utils/blocks');

const router = express.Router();
router.use(authenticate(['candidate', 'employer']));

const MAX_LENGTH = 4000;

// GET /api/messages — conversations with at least one message, newest first.
// Ones where the user has only sent automatic updates are left out: otherwise
// every applicant an employer opens would land in their own inbox.
router.get(
  '/',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT t.*, m.body AS last_body, m.created_at AS last_at, m.sender_id = $1 AS last_is_mine,
              (SELECT COUNT(*)::int FROM messages x
                WHERE x.application_id = t.application_id AND x.sender_id <> $1 AND x.read_at IS NULL) AS unread
         FROM (SELECT ${THREAD_COLS} ${THREADS}) t
         JOIN LATERAL (SELECT body, created_at, sender_id FROM messages
                        WHERE application_id = t.application_id
                        ORDER BY created_at DESC LIMIT 1) m ON TRUE
        WHERE EXISTS (SELECT 1 FROM messages x
                       WHERE x.application_id = t.application_id
                         AND (x.sender_id <> $1 OR x.kind IN ('text', 'interview')))
        ORDER BY m.created_at DESC
        LIMIT 200`,
      [req.user.id]
    );
    res.json(rows);
  })
);

// GET /api/messages/badges — the numbers shown on the app's tabs.
// Invites sit in the candidate's inbox, so unseen ones count as unread.
router.get(
  '/badges',
  asyncRoute(async (req, res) => {
    const { rows } = await query(
      `SELECT
         (SELECT COUNT(*)::int
            FROM messages m
            JOIN applications a ON a.id = m.application_id
            JOIN jobs j ON j.id = a.job_id
           WHERE (a.candidate_id = $1 OR j.employer_id = $1)
             AND m.sender_id <> $1 AND m.read_at IS NULL)
         + (SELECT COUNT(*)::int ${openInvites('$1')} AND i.seen_at IS NULL) AS unread,
         (SELECT COUNT(*)::int
            FROM applications a JOIN jobs j ON j.id = a.job_id
           WHERE j.employer_id = $1 AND a.status = 'pending') AS new_applicants`,
      [req.user.id]
    );
    res.json(rows[0]);
  })
);

// GET /api/messages/:applicationId — newest first; marks the other side's as read
router.get(
  '/:applicationId',
  asyncRoute(async (req, res) => {
    const thread = await findThread(req.user.id, req.params.applicationId);
    if (!thread) return res.status(404).json({ error: 'Conversation not found.' });

    const { rows } = await query(
      `SELECT m.id, m.body, m.kind, m.created_at, m.read_at, m.sender_id = $2 AS mine, to_jsonb(i) AS interview
         FROM messages m LEFT JOIN interviews i ON i.id = m.interview_id
        WHERE m.application_id = $1
        ORDER BY m.created_at DESC LIMIT 200`,
      [thread.application_id, req.user.id]
    );
    await query(
      'UPDATE messages SET read_at = now() WHERE application_id = $1 AND sender_id <> $2 AND read_at IS NULL',
      [thread.application_id, req.user.id]
    );
    res.json({ ...thread, messages: rows });
  })
);

// POST /api/messages/:applicationId — { body }
router.post(
  '/:applicationId',
  asyncRoute(async (req, res) => {
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (!body) return res.status(400).json({ error: 'Write a message first.' });
    if (body.length > MAX_LENGTH) {
      return res.status(400).json({ error: `Messages can be up to ${MAX_LENGTH} characters.` });
    }
    const thread = await findThread(req.user.id, req.params.applicationId);
    if (!thread) return res.status(404).json({ error: 'Conversation not found.' });
    if (thread.blocked) return res.status(403).json(BLOCKED);

    const { rows } = await query(
      `INSERT INTO messages (application_id, sender_id, body) VALUES ($1, $2, $3)
       RETURNING id, body, kind, created_at, read_at, TRUE AS mine`,
      [thread.application_id, req.user.id, body]
    );
    pushTo(thread.with_id, 'message', thread.application_id);
    res.status(201).json(rows[0]);
  })
);

module.exports = router;
