const express = require('express');
const { query } = require('../db');
const cache = require('../utils/cache');
const { countViews } = require('../utils/views');
const { asyncRoute } = require('../utils/validate');

const router = express.Router();

// GET /api/ads/active?audience=candidate|employer
router.get(
  '/active',
  asyncRoute(async (req, res) => {
    const audience = ['candidate', 'employer'].includes(req.query.audience)
      ? req.query.audience
      : 'candidate';

    const load = () => query(
      `SELECT id, sponsor_name, title, banner_image_url, target_url
         FROM sponsorships
        WHERE is_active = TRUE
          AND NOW() BETWEEN start_date AND end_date
          AND target_audience IN ($1, 'both')
        ORDER BY created_at DESC`,
      [audience]
    ).then((r) => r.rows);

    const list = await cache.remember(`ads:${audience}`, 10, load);
    countViews(JSON.parse(list.json).map((ad) => ad.id));
    cache.send(req, res, list);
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
