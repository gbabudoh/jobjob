const express = require('express');
const { query } = require('../db');
const cache = require('../utils/cache');
const { asyncRoute } = require('../utils/validate');

const router = express.Router();

// GET /api/categories
router.get(
  '/',
  asyncRoute(async (req, res) => {
    const list = await cache.remember('categories', 300, async () =>
      (await query('SELECT id, name, slug FROM categories ORDER BY name ASC')).rows
    );
    cache.send(req, res, list);
  })
);

module.exports = router;
