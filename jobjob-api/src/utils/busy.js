/** What to do when more is being asked of the server than it can do in time. */

const BUSY = {
  error: 'JOBJOB is busy right now. Please try again in a moment.',
  code: 'BUSY',
};

/** Requests that may queue for the database before new ones are turned away. */
const MAX_WAITING = 100;

const DATABASE_BUSY = new Set([
  '57014', // a query ran past its time limit
  '53300', // the database has no connections left
  '57P01', '57P02', '57P03', // it is restarting
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT',
]);

const isBusy = (err) =>
  DATABASE_BUSY.has(err?.code) ||
  /timeout exceeded when trying to connect|connection terminated/i.test(err?.message || '');

const sendBusy = (res) => res.set('Retry-After', '3').status(503).json(BUSY);

/** Answered from memory, so these keep working while the database is overloaded. */
const REMEMBERED = /^\/(jobs|places|places\/jobs|categories|ads\/active|health)\/?$/;

/** Turns requests away at once when the queue is full, rather than letting them all time out. */
const turnAwayWhenFull = (pool) => (req, res, next) => {
  if (pool.waitingCount < MAX_WAITING) return next();
  if (req.method === 'GET' && REMEMBERED.test(req.path)) return next();
  return sendBusy(res);
};

module.exports = { isBusy, sendBusy, turnAwayWhenFull, MAX_WAITING };
