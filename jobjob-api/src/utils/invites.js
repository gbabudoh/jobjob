const { liveClause } = require('./listing');

/**
 * FROM/WHERE for the invites a candidate can still act on: the role is live,
 * and they have neither applied nor said no. `param` is their user id.
 */
const openInvites = (param) => `
  FROM invites i
  JOIN jobs j  ON j.id = i.job_id
  JOIN users u ON u.id = j.employer_id
 WHERE i.candidate_id = ${param} AND i.dismissed_at IS NULL AND ${liveClause('j')}
   AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id = i.job_id AND a.candidate_id = i.candidate_id)`;

module.exports = { openInvites };
