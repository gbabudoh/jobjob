const { query } = require('../db');

/**
 * Records an admin action. Audit writes must never break the action itself,
 * so failures are logged and swallowed.
 */
function audit(req, { action, targetType = null, targetId = null, targetLabel = null, detail = null }) {
  const admin = req.user || {};
  query(
    `INSERT INTO admin_audit_log
       (admin_id, admin_email, action, target_type, target_id, target_label, detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [admin.id || null, admin.email || 'unknown', action, targetType, targetId ? String(targetId) : null, targetLabel, detail]
  ).catch((err) => console.error('[audit] write failed:', err.message));
}

module.exports = { audit };
