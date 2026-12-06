const express = require('express');
const { query } = require('../db');
const { asyncRoute } = require('../utils/validate');

const router = express.Router();

// GET /api/ads/active?audience=candidate|employer
router.get(
  '/active',
  asyncRoute(async (req, res) => {
    const audience = ['candidate', 'employer'].includes(req.query.audience)
      ? req.query.audience
      : 'candidate';

    const { rows } = await query(
      `SELECT id, sponsor_name, title, banner_image_url, target_url
         FROM sponsorships
        WHERE is_active = TRUE
          AND NOW() BETWEEN start_date AND end_date
          AND target_audience IN ($1, 'both')
        ORDER BY created_at DESC`,
      [audience]
    );

    if (rows.length) {
      // Fire-and-forget: a failed impression count must never break the feed.
      query('UPDATE sponsorships SET impressions = impressions + 1 WHERE id = ANY($1::uuid[])', [
        rows.map((a) => a.id),
      ]).catch((err) => console.error('[ads] impression update failed:', err.message));
    }
    res.json(rows);
  })
);

// POST /api/ads/:id/click
router.post(
  '/:id/click',
  asyncRoute(async (req, res) => {
    await query('UPDATE sponsorships SET clicks = clicks + 1 WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  })
);

module.exports = router;
