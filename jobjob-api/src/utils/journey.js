/**
 * An application's journey. Every step the employer takes goes through
 * advance(), which changes the status and tells the candidate in one go.
 */

const { isBlocked } = require('./blocks');

/** Which statuses each step can follow. Also what stops a double tap sending twice. */
const FROM = {
  reviewed: ['pending'],
  shortlisted: ['pending', 'reviewed', 'rejected'],
  interview: ['pending', 'reviewed', 'shortlisted', 'interview'],
  hired: ['reviewed', 'shortlisted', 'interview'],
  rejected: ['pending', 'reviewed', 'shortlisted', 'interview'],
};

const TELL = {
  reviewed: (company) => `${company} has opened your application and looked at your CV.`,
  shortlisted: (_company, role) => `Good news! You have been shortlisted for ${role}.`,
  interview: (_company, role) => `You are invited to an interview for ${role}.`,
  hired: (company, role) => `Congratulations! ${company} has chosen you for ${role}. They will be in touch about the next steps.`,
  rejected: (company, role) =>
    `Thank you for applying for ${role}. ${company} will not be taking your application further this time.`,
};

/** Steps that still work after a block. They tidy up, and the candidate is not messaged. */
const QUIET = ['reviewed', 'rejected'];

/** Interviews that are still going ahead or being arranged. */
const OPEN = "('invited', 'accepted', 'new_time', 'declined')";

/**
 * Moves one of `employerId`'s applications to `to`. `interview` is needed for
 * that step. Call inside a transaction.
 * Returns null if it is not theirs, else { status }, plus `notify` (the candidate's
 * id) if they were sent a message, or `blocked` if a block stopped the step.
 */
async function advance(client, { applicationId, employerId, to, interview }) {
  const { rows } = await client.query(
    `SELECT a.status, a.candidate_id, j.title, COALESCE(u.company_name, u.full_name) AS company,
            ${isBlocked('a.candidate_id', 'j.employer_id')} AS blocked
       FROM applications a
       JOIN jobs j  ON j.id = a.job_id
       JOIN users u ON u.id = j.employer_id
      WHERE a.id = $1 AND j.employer_id = $2
        FOR UPDATE OF a`,
    [applicationId, employerId]
  );
  const app = rows[0];
  if (!app) return null;
  if (!FROM[to].includes(app.status)) return { status: app.status };
  if (app.blocked && !QUIET.includes(to)) return { status: app.status, blocked: true };

  let interviewId = null;
  if (to === 'interview' || to === 'rejected') {
    await client.query(`UPDATE interviews SET state = $2 WHERE application_id = $1 AND state IN ${OPEN}`, [
      applicationId,
      to === 'interview' ? 'replaced' : 'cancelled',
    ]);
  }
  if (to === 'interview') {
    const made = await client.query(
      'INSERT INTO interviews (application_id, starts_at, mode, place, note) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [applicationId, interview.starts_at, interview.mode, interview.place, interview.note]
    );
    interviewId = made.rows[0].id;
  }

  await client.query('UPDATE applications SET status = $2 WHERE id = $1', [applicationId, to]);
  if (app.blocked) return { status: to };
  await client.query(
    'INSERT INTO messages (application_id, sender_id, body, kind, interview_id) VALUES ($1, $2, $3, $4, $5)',
    [applicationId, employerId, TELL[to](app.company, app.title), to, interviewId]
  );
  return { status: to, notify: app.candidate_id };
}

/**
 * SELECT columns for a progress line, given an `applications a` in the query:
 * the steps announced so far, and the interview currently on the table.
 */
const JOURNEY_COLS = `
  ARRAY(SELECT DISTINCT m.kind::text FROM messages m WHERE m.application_id = a.id AND m.kind <> 'text') AS reached,
  (SELECT to_jsonb(i) FROM interviews i
    WHERE i.application_id = a.id AND i.state IN ${OPEN} LIMIT 1) AS interview`;

module.exports = { advance, JOURNEY_COLS };
