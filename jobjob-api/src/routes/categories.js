const express = require('express');
const { query } = require('../db');
const { asyncRoute } = require('../utils/validate');

const router = express.Router();

// GET /api/categories
router.get(
  '/',
  asyncRoute(async (_req, res) => {
    const { rows } = await query('SELECT id, name, slug FROM categories ORDER BY name ASC');
    res.json(rows);
  })
);

module.exports = router;
