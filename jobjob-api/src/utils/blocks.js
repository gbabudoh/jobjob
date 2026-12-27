/** SQL for who has blocked whom. Arguments are column names or $n parameters. */

/** True if `a` has blocked `b`. */
const hasBlocked = (a, b) => `EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = ${a} AND bl.blocked_id = ${b})`;

/** True if either has blocked the other. A block stops contact both ways. */
const isBlocked = (a, b) => `(${hasBlocked(a, b)} OR ${hasBlocked(b, a)})`;

/** How `me` sees it: 'mine' (they can undo it), 'theirs' or null. */
const blockState = (me, them) =>
  `CASE WHEN ${hasBlocked(me, them)} THEN 'mine' WHEN ${hasBlocked(them, me)} THEN 'theirs' END`;

/** The refusal shown to either side. It does not say who blocked whom. */
const BLOCKED = { error: 'You cannot contact each other on JOBJOB.', code: 'BLOCKED' };

module.exports = { hasBlocked, isBlocked, blockState, BLOCKED };
