/**
 * Lets a list hand a row it already has to the detail screen, so the screen
 * opens instantly. Route params then only carry ids, which keeps web URLs
 * clean and lets a refreshed page load its own data.
 */
const records = new Map();

export const remember = (kind, id, record) => records.set(`${kind}:${id}`, record);
export const recall = (kind, id) => records.get(`${kind}:${id}`) || null;
export const forgetAll = () => records.clear();
