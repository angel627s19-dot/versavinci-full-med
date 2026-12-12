import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/index.js';
import { getUserPermissionsMap, requireAuth, signToken } from '../middleware/auth.js';
import { asyncHandler, logAudit } from '../middleware/audit.js';
import { upload } from '../middleware/upload.js';

const router = Router();

router.post('/login', asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }
  const db = getDb();
  const user = await db.get(`
    SELECT u.*, r.name as role_name, r.panel_type
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE u.username = ? OR u.email = ?
  `, username.trim(), username.trim());

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  if (!user.is_active) {
    return res.status(403).json({ error: 'Account is deactivated. Contact Admin.' });
  }

  await db.run("UPDATE users SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", user.id);
  await logAudit(db, { user, module: 'auth', action: 'login', entityType: 'user', entityId: user.id, details: `User ${user.username} logged in`, ip: req.ip });

  const permissions = await getUserPermissionsMap(db, user.id, user.role_id, user.role_name);
  const token = await signToken(user);

  const emp = await db.get('SELECT id, employee_code, designation, joining_date FROM employees WHERE user_id = ?', user.id);

  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      full_name: user.full_name,
      phone: user.phone,
      avatar_url: user.avatar_url,
      role_id: user.role_id,
      role_name: user.role_name,
      panel_type: user.panel_type,
      branch_id: user.branch_id,
      employee: emp || null,
      permissions,
    },
  });
}));

router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  await logAudit(db, { user: req.user, module: 'auth', action: 'logout', entityType: 'user', entityId: req.user.id, details: `User ${req.user.username} logged out`, ip: req.ip });
  res.json({ ok: true });
}));

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const emp = await db.get('SELECT id, employee_code, designation, joining_date, status FROM employees WHERE user_id = ?', req.user.id);
  const loginHistory = await db.all(`
    SELECT action, details, created_at, ip_address
    FROM audit_logs
    WHERE user_id = ? AND module = 'auth'
    ORDER BY id DESC LIMIT 15
  `, req.user.id);

  res.json({
    user: { ...req.user, employee: emp || null },
    loginHistory,
  });
}));

router.put('/profile', requireAuth, asyncHandler(async (req, res) => {
  const { full_name, email, phone } = req.body || {};
  const db = getDb();
  await db.run(`
    UPDATE users SET full_name = COALESCE(?, full_name), email = COALESCE(?, email), phone = COALESCE(?, phone), updated_at = datetime('now')
    WHERE id = ?
  `, full_name || null, email || null, phone || null, req.user.id);
  await logAudit(db, { user: req.user, module: 'profile', action: 'update', entityType: 'user', entityId: req.user.id, details: 'Updated own profile' });
  const updated = await db.get('SELECT id, username, email, full_name, phone, avatar_url FROM users WHERE id = ?', req.user.id);
  res.json({ user: updated });
}));

router.post('/profile/avatar', requireAuth, upload.single('avatar'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded' });
  const avatarUrl = `/uploads/${req.file.filename}`;
  const db = getDb();
  await db.run("UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?", avatarUrl, req.user.id);
  res.json({ avatar_url: avatarUrl });
}));

router.post('/change-password', requireAuth, asyncHandler(async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password || new_password.length < 6) {
    return res.status(400).json({ error: 'Current password and new password (min 6 chars) are required' });
  }
  const db = getDb();
  const user = await db.get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!bcrypt.compareSync(current_password, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  const newHash = bcrypt.hashSync(new_password, 10);
  await db.run("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", newHash, req.user.id);
  await logAudit(db, { user: req.user, module: 'profile', action: 'change_password', entityType: 'user', entityId: req.user.id, details: 'Changed password' });
  res.json({ ok: true });
}));

export default router;
