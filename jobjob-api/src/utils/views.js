/**
 * Counts banner views in memory and saves them together every few seconds.
 * Saving each one would make every visitor queue to update the same row.
 */
const { query } = require('../db');

const SAVE_MS = 5000;

let counts = new Map();
let timer = null;

const later = () => {
  timer = timer || setTimeout(save, SAVE_MS).unref();
};

const add = (id, n) => counts.set(id, (counts.get(id) || 0) + n);

async function save() {
  clearTimeout(timer);
  timer = null;
  if (!counts.size) return;
  const saving = counts;
  counts = new Map();
  try {
    await query(
      `UPDATE sponsorships s SET impressions = s.impressions + v.n
         FROM unnest($1::uuid[], $2::int[]) AS v(id, n) WHERE s.id = v.id`,
      [[...saving.keys()], [...saving.values()]]
    );
  } catch (err) {
    console.error('[ads] saving views failed, will retry:', err.message);
    saving.forEach((n, id) => add(id, n));
    later();
  }
}

function countViews(ids) {
  ids.forEach((id) => add(id, 1));
  if (ids.length) later();
}

module.exports = { countViews, saveViews: save };
