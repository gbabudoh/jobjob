/**
 * Inserts one 30-day demo sponsorship so SponsorBanner can be verified end-to-end.
 * Usage: npm run seed:ads
 */
require('dotenv').config();
const { pool } = require('../src/db');

(async () => {
  try {
    const { rows } = await pool.query(
      `INSERT INTO sponsorships
         (sponsor_name, title, banner_image_url, target_url, target_audience, start_date, end_date)
       VALUES ('JOBJOB Partners', 'Hire faster with verified candidates',
               $1, 'https://jobjob.co.uk', 'both', NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days')
       RETURNING id`,
      [`${(process.env.PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/+$/, '')}/uploads/demo-banner.png`]
    );
    console.log('[seed] demo sponsorship created:', rows[0].id);
    console.log('[seed] drop a demo-banner.png into ./uploads to see the creative.');
  } catch (err) {
    console.error('[seed] failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
