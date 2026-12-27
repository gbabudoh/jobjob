const express = require('express');
const { withTransaction } = require('../db');
const { authenticate } = require('../middleware/auth');
const { pushTo } = require('../utils/push');
const { asyncRoute, isUuid, str } = require('../utils/validate');
const { isBlocked, BLOCKED } = require('../utils/blocks');

const router = express.Router();
router.use(authenticate(['candidate']));

const REPLY = {
  accepted: 'I accept the interview.',
  new_time: 'Could we find another time?',
  declined: 'I am unable to attend the interview.',
};

// POST /api/interviews/:id/reply — { answer, note }. The answer also goes to
// the employer as a message. A reply can be changed until the interview starts.
router.post(
  '/:id/reply',
  asyncRoute(async (req, res) => {
    const { answer } = req.body;
    if (!Object.hasOwn(REPLY, answer)) return res.status(400).json({ error: 'Choose an answer.' });
    if (req.body.note && !str(req.body.note, 1000)) {
      return res.status(400).json({ error: 'Notes can be up to 1000 characters.' });
    }
    const note = str(req.body.note, 1000);
    if (answer === 'new_time' && !note) return res.status(400).json({ error: 'Say when you are free.' });
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Interview not found.' });

    const out = await withTransaction(async (client) => {
      // Lock the application first, as advance() does, then read the interview.
      const { rows: apps } = await client.query(
        `SELECT a.id, a.status, j.employer_id, ${isBlocked('a.candidate_id', 'j.employer_id')} AS blocked
           FROM applications a JOIN jobs j ON j.id = a.job_id
          WHERE a.candidate_id = $2 AND a.id = (SELECT application_id FROM interviews WHERE id = $1)
            FOR UPDATE OF a`,
        [req.params.id, req.user.id]
      );
      if (!apps[0]) return { status: 404, error: 'Interview not found.' };
      if (apps[0].blocked) return { status: 403, error: BLOCKED.error };
      const { rows } = await client.query('SELECT state, starts_at, mode FROM interviews WHERE id = $1', [req.params.id]);
      const { state, starts_at: startsAt, mode } = rows[0];
      if (apps[0].status !== 'interview' || !['invited', 'accepted', 'new_time'].includes(state)) {
        return { status: 409, error: 'This interview invite is no longer open.' };
      }
      if (startsAt <= new Date()) return { status: 409, error: 'This interview time has passed.' };
      if (state === answer && !note) return {};
      if (answer === 'accepted' && mode === 'phone') {
        const cv = await client.query("SELECT 1 FROM cvs WHERE candidate_id = $1 AND trim(phone) <> ''", [req.user.id]);
        if (!cv.rows[0]) {
          return { status: 409, error: 'The employer needs a number to call. Add your phone number in My CV, then accept.' };
        }
      }

      await client.query('UPDATE interviews SET state = $2 WHERE id = $1', [req.params.id, answer]);
      await client.query('INSERT INTO messages (application_id, sender_id, body) VALUES ($1, $2, $3)', [
        apps[0].id,
        req.user.id,
        [REPLY[answer], note].filter(Boolean).join(' '),
      ]);
      return { application: apps[0] };
    });
    if (out.error) return res.status(out.status).json({ error: out.error });
    if (out.application) pushTo(out.application.employer_id, 'interview_reply', out.application.id);
    res.json({ state: answer });
  })
);

module.exports = router;
