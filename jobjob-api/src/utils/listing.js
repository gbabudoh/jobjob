/**
 * Listing lifecycle rules, in one place.
 *
 * A role is *live* when it is active, has not passed its expiry date AND its
 * employer is not suspended.
 * Expiry is evaluated in the query rather than flipped by a scheduled job,
 * so there is no cron to run, nothing to drift if the server is restarted,
 * and no window where an expired role is still visible.
 */

/** How long a new or reposted listing stays live. */
const LISTING_DAYS = Math.max(1, Number(process.env.JOB_LISTING_DAYS) || 30);

/** Predicate for a live role. `alias` is the jobs table alias in the query. */
const liveClause = (alias = 'j') => `${alias}.status = 'active' AND ${alias}.expires_at > now()
  AND NOT EXISTS (SELECT 1 FROM users owner WHERE owner.id = ${alias}.employer_id AND owner.status = 'suspended')`;

/** When a role was last put in front of candidates — a repost moves it up. */
const listedAt = (alias = 'j') => `COALESCE(${alias}.reposted_at, ${alias}.created_at)`;

/** SQL expression for a fresh expiry date. */
const freshExpiry = () => `now() + INTERVAL '${LISTING_DAYS} days'`;

/**
 * Human lifecycle state for a row the employer owns. Candidates never see
 * anything but live roles, so this is for the employer's own screens.
 */
function lifecycle(job) {
  if (!job) return null;
  if (job.status !== 'active') return 'closed';
  return new Date(job.expires_at).getTime() <= Date.now() ? 'expired' : 'live';
}

module.exports = { LISTING_DAYS, liveClause, listedAt, freshExpiry, lifecycle };
