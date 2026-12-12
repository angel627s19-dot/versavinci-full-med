import jwt from 'jsonwebtoken';
import { getDb } from '../db/index.js';

const JWT_SECRET = process.env.JWT_SECRET || 'medcare-pharmacy-dev-secret-change-in-prod';

export async function signToken(user) {
  const db = getDb();
  const timeoutRow = await db.get("SELECT setting_value FROM settings WHERE setting_key = 'session_timeout_minutes'");
  const minutes = Number(timeoutRow?.setting_value || 480);
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      roleId: user.role_id,
      roleName: user.role_name,
      panelType: user.panel_type,
      branchId: user.branch_id || 1,
    },
    JWT_SECRET,
    { expiresIn: `${Math.max(15, minutes)}m` }
  );
}

export async function getUserPermissionsMap(db, userId, roleId, roleName) {
  if (roleName === 'Admin' || roleName === 'Super Admin') {
    const allPerms = await db.all('SELECT module_key, action_key FROM permissions');
    const map = {};
    for (const p of allPerms) {
      if (!map[p.module_key]) map[p.module_key] = {};
      map[p.module_key][p.action_key] = true;
    }
    return map;
  }

  const roleRows = await db.all(`
    SELECT p.module_key, p.action_key, rp.allowed
    FROM role_permissions rp
    JOIN permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = ?
  `, roleId);

  const map = {};
  for (const r of roleRows) {
    if (!map[r.module_key]) map[r.module_key] = {};
    map[r.module_key][r.action_key] = Boolean(r.allowed);
  }

  const userRows = await db.all(`
    SELECT p.module_key, p.action_key, up.allowed
    FROM user_permissions up
    JOIN permissions p ON p.id = up.permission_id
    WHERE up.user_id = ?
  `, userId);

  for (const u of userRows) {
    if (!map[u.module_key]) map[u.module_key] = {};
    map[u.module_key][u.action_key] = Boolean(u.allowed);
  }
  return map;
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    const user = await db.get(`
      SELECT u.id, u.username, u.email, u.full_name, u.phone, u.avatar_url, u.role_id, u.branch_id, u.is_active,
             r.name as role_name, r.panel_type
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
    `, payload.sub);

    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Account inactive or not found' });
    }
    user.permissions = await getUserPermissionsMap(db, user.id, user.role_id, user.role_name);
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

export function requirePermission(moduleKey, actionKey = 'view') {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role_name === 'Admin' || req.user.role_name === 'Super Admin') {
      return next();
    }
    const allowed = Boolean(req.user.permissions?.[moduleKey]?.[actionKey]);
    if (!allowed) {
      return res.status(403).json({
        error: `Access denied: missing '${actionKey}' permission for '${moduleKey}'`,
      });
    }
    next();
  };
}

export function requireAdminPanel(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.panel_type !== 'admin' && req.user.panel_type !== 'super_admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}
