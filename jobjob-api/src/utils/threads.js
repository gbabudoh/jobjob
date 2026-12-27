const { query } = require('../db');
const { isUuid } = require('./validate');
const { blockState } = require('./blocks');

/**
 * One conversation per application. $1 is always the signed-in user, and this
 * clause is the only thing that lets them in: they applied, or own the role.
 */
const THREADS = `
  FROM applications a
  JOIN jobs j   ON j.id = a.job_id
  JOIN users cu ON cu.id = a.candidate_id
  JOIN users eu ON eu.id = j.employer_id
 WHERE (a.candidate_id = $1 OR j.employer_id = $1)`;

const WITH_ID = 'CASE WHEN a.candidate_id = $1 THEN eu.id ELSE cu.id END';

const THREAD_COLS = `
  a.id AS application_id, a.job_id, a.status AS application_status, j.title AS job_title,
  CASE WHEN a.candidate_id = $1 THEN COALESCE(eu.company_name, eu.full_name) ELSE cu.full_name END AS with_name,
  ${WITH_ID} AS with_id`;

/** One conversation, with `blocked` as this user sees it, or null if they are not in it. */
async function findThread(userId, applicationId) {
  if (!isUuid(applicationId)) return null;
  const { rows } = await query(
    `SELECT ${THREAD_COLS}, ${blockState('$1', WITH_ID)} AS blocked ${THREADS} AND a.id = $2`,
    [userId, applicationId]
  );
  return rows[0] || null;
}

module.exports = { THREADS, THREAD_COLS, findThread };
