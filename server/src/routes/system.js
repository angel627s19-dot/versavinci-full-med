import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { getDataDir, getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logAudit } from '../middleware/audit.js';

const router = Router();

// --- NOTIFICATIONS ---
router.get('/notifications', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all('SELECT * FROM notifications ORDER BY id DESC LIMIT 100');
  res.json({ notifications: rows });
}));

router.post('/notifications/read-all', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  await db.run('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
  res.json({ ok: true });
}));

router.post('/notifications/:id/read', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  await db.run('UPDATE notifications SET is_read = 1 WHERE id = ?', Number(req.params.id));
  res.json({ ok: true });
}));

// --- AUDIT LOGS ---
router.get('/audit-logs', requireAuth, requirePermission('audit_logs', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { module = '', username = '', from, to } = req.query;
  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  const params = [];
  if (module) {
    sql += ' AND module = ?';
    params.push(module);
  }
  if (username) {
    sql += ' AND username LIKE ?';
    params.push(`%${username}%`);
  }
  if (from) {
    sql += ' AND substr(created_at, 1, 10) >= ?';
    params.push(from);
  }
  if (to) {
    sql += ' AND substr(created_at, 1, 10) <= ?';
    params.push(to);
  }
  sql += ' ORDER BY id DESC LIMIT 250';
  res.json({ logs: await db.all(sql, ...params) });
}));

// --- SETTINGS & BRANCHES ---
router.get('/settings', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all('SELECT setting_key, setting_value FROM settings');
  const settings = Object.fromEntries(rows.map((r) => [r.setting_key, r.setting_value]));
  const branches = await db.all('SELECT * FROM branches ORDER BY id ASC');
  res.json({ settings, branches });
}));

router.put('/settings', requireAuth, requirePermission('settings', 'edit'), asyncHandler(async (req, res) => {
  const updates = req.body || {};
  const db = getDb();
  await withTransaction(db, async (tx) => {
    for (const [k, v] of Object.entries(updates)) {
      await tx.run(`
        INSERT INTO settings (setting_key, setting_value, updated_at)
        VALUES (?, ?, datetime('now'))
        ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')
      `, k, String(v ?? ''));
    }
    await logAudit(tx, { user: req.user, module: 'settings', action: 'update', details: `Updated keys: ${Object.keys(updates).join(', ')}` });
  });
  res.json({ ok: true });
}));

router.post('/branches', requireAuth, requirePermission('settings', 'add'), asyncHandler(async (req, res) => {
  const { name, code, address, phone, gstin } = req.body || {};
  if (!name || !code) return res.status(400).json({ error: 'Branch name and code are required' });
  const db = getDb();
  const info = await db.run('INSERT INTO branches (name, code, address, phone, gstin) VALUES (?, ?, ?, ?, ?)', name, code, address || null, phone || null, gstin || null);
  res.status(201).json({ branch: await db.get('SELECT * FROM branches WHERE id = ?', Number(info.lastInsertRowid)) });
}));

// --- BACKUP & RESTORE ---
const BACKUP_TABLES = [
  'branches', 'roles', 'permissions', 'role_permissions', 'user_permissions',
  'categories', 'manufacturers', 'medicines', 'medicine_batches', 'suppliers',
  'purchases', 'purchase_items', 'purchase_returns', 'purchase_return_items',
  'customers', 'sales', 'sale_items', 'sales_returns', 'sales_return_items',
  'payments', 'expenses', 'stock_transactions', 'employees', 'attendance',
  'salary_records', 'notifications', 'settings',
];

function getBackupsDir() {
  const dir = path.join(getDataDir(), 'backups');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

router.get('/backups', requireAuth, requirePermission('backup', 'view'), asyncHandler(async (req, res) => {
  const dir = getBackupsDir();
  const files = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const stat = fs.statSync(path.join(dir, f));
      return { filename: f, sizeBytes: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ backups: files });
}));

router.post('/backups/create', requireAuth, requirePermission('backup', 'add'), asyncHandler(async (req, res) => {
  const db = getDb();
  const snapshot = {
    createdAt: new Date().toISOString(),
    createdBy: req.user.username,
    tables: {},
  };
  for (const t of BACKUP_TABLES) {
    snapshot.tables[t] = await db.all(`SELECT * FROM ${t}`);
  }
  const filename = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const filePath = path.join(getBackupsDir(), filename);
  fs.writeFileSync(filePath, JSON.stringify(snapshot, null, 2));
  await logAudit(db, { user: req.user, module: 'backup', action: 'create', details: `Created backup ${filename}` });
  res.status(201).json({ filename, createdAt: snapshot.createdAt });
}));

router.get('/backups/:filename/download', requireAuth, requirePermission('backup', 'export'), asyncHandler(async (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(getBackupsDir(), safeName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Backup not found' });
  res.download(filePath, safeName);
}));

router.post('/backups/restore', requireAuth, requirePermission('backup', 'edit'), asyncHandler(async (req, res) => {
  const { filename, snapshot } = req.body || {};
  let data = snapshot;
  if (filename) {
    const safeName = path.basename(filename);
    const filePath = path.join(getBackupsDir(), safeName);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Backup file not found' });
    data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  if (!data?.tables) return res.status(400).json({ error: 'Invalid backup payload' });

  const db = getDb();
  // Delete in reverse FK order (skipping users table since users aren't wiped)
  const RESTORE_ORDER = BACKUP_TABLES.filter((t) => !['branches', 'roles', 'permissions', 'role_permissions'].includes(t));
  await withTransaction(db, async (tx) => {
    for (const t of [...RESTORE_ORDER].reverse()) {
      if (Array.isArray(data.tables[t])) {
        await tx.run(`DELETE FROM ${t}`);
      }
    }
    for (const t of RESTORE_ORDER) {
      const rows = data.tables[t];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const cols = Object.keys(rows[0]);
      const placeholders = cols.map(() => '?').join(',');
      const sql = `INSERT INTO ${t} (${cols.join(',')}) VALUES (${placeholders})`;
      for (const r of rows) {
        await tx.run(sql, ...cols.map((c) => r[c]));
      }
    }
    await logAudit(tx, { user: req.user, module: 'backup', action: 'restore', details: `Restored backup ${filename || 'uploaded'}` });
  });
  res.json({ ok: true });
}));

export default router;
