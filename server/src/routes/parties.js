import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logAudit } from '../middleware/audit.js';

const router = Router();

// --- SUPPLIERS ---
router.get('/suppliers', requireAuth, requirePermission('suppliers', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { q = '' } = req.query;
  let sql = 'SELECT * FROM suppliers WHERE 1=1';
  const params = [];
  if (q) {
    sql += ' AND (name LIKE ? OR contact_person LIKE ? OR mobile LIKE ? OR gst_number LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  sql += ' ORDER BY name ASC';
  res.json({ suppliers: await db.all(sql, ...params) });
}));

router.get('/suppliers/:id/ledger', requireAuth, requirePermission('suppliers', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const supplier = await db.get('SELECT * FROM suppliers WHERE id = ?', id);
  if (!supplier) return res.status(404).json({ error: 'Supplier not found' });

  const purchases = await db.all('SELECT * FROM purchases WHERE supplier_id = ? ORDER BY id DESC', id);
  const payments = await db.all("SELECT * FROM payments WHERE party_type = 'supplier' AND party_id = ? ORDER BY id DESC", id);
  const returns = await db.all('SELECT * FROM purchase_returns WHERE supplier_id = ? ORDER BY id DESC', id);
  res.json({ supplier, purchases, payments, returns });
}));

router.post('/suppliers', requireAuth, requirePermission('suppliers', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Supplier name is required' });
  const db = getDb();
  const opening = Number(b.opening_balance || 0);
  const info = await db.run(`
    INSERT INTO suppliers (name, contact_person, mobile, email, address, gst_number, opening_balance, current_balance)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, b.name.trim(), b.contact_person || null, b.mobile || null, b.email || null, b.address || null, b.gst_number || null, opening, opening);
  await logAudit(db, { user: req.user, module: 'suppliers', action: 'create', entityType: 'supplier', entityId: info.lastInsertRowid, details: b.name });
  res.status(201).json({ supplier: await db.get('SELECT * FROM suppliers WHERE id = ?', Number(info.lastInsertRowid)) });
}));

router.put('/suppliers/:id', requireAuth, requirePermission('suppliers', 'edit'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM suppliers WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Supplier not found' });
  const b = req.body || {};
  await db.run('UPDATE suppliers SET name = ?, contact_person = ?, mobile = ?, email = ?, address = ?, gst_number = ?, is_active = ? WHERE id = ?',
    b.name ?? existing.name,
    b.contact_person ?? existing.contact_person,
    b.mobile ?? existing.mobile,
    b.email ?? existing.email,
    b.address ?? existing.address,
    b.gst_number ?? existing.gst_number,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  res.json({ supplier: await db.get('SELECT * FROM suppliers WHERE id = ?', id) });
}));

// --- CUSTOMERS ---
router.get('/customers', requireAuth, requirePermission('customers', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { q = '' } = req.query;
  let sql = `
    SELECT c.*,
      COALESCE((SELECT SUM(grand_total) FROM sales s WHERE s.customer_id = c.id AND s.status = 'completed'), 0) as total_purchase,
      COALESCE((SELECT SUM(paid_amount) FROM sales s WHERE s.customer_id = c.id AND s.status = 'completed'), 0) as total_paid
    FROM customers c WHERE 1=1
  `;
  const params = [];
  if (q) {
    sql += ' AND (c.name LIKE ? OR c.mobile LIKE ? OR c.email LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ' ORDER BY c.name ASC';
  res.json({ customers: await db.all(sql, ...params) });
}));

router.get('/customers/:id/ledger', requireAuth, requirePermission('customers', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });

  const sales = await db.all('SELECT * FROM sales WHERE customer_id = ? ORDER BY id DESC', id);
  const payments = await db.all("SELECT * FROM payments WHERE party_type = 'customer' AND party_id = ? ORDER BY id DESC", id);
  const returns = await db.all('SELECT * FROM sales_returns WHERE customer_id = ? ORDER BY id DESC', id);
  res.json({ customer, sales, payments, returns });
}));

router.post('/customers', requireAuth, requirePermission('customers', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Customer name is required' });
  const db = getDb();
  const opening = Number(b.opening_balance || 0);
  const info = await db.run(`
    INSERT INTO customers (name, mobile, email, address, opening_balance, current_due)
    VALUES (?, ?, ?, ?, ?, ?)
  `, b.name.trim(), b.mobile || null, b.email || null, b.address || null, opening, opening);
  await logAudit(db, { user: req.user, module: 'customers', action: 'create', entityType: 'customer', entityId: info.lastInsertRowid, details: b.name });
  res.status(201).json({ customer: await db.get('SELECT * FROM customers WHERE id = ?', Number(info.lastInsertRowid)) });
}));

router.put('/customers/:id', requireAuth, requirePermission('customers', 'edit'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM customers WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Customer not found' });
  const b = req.body || {};
  await db.run('UPDATE customers SET name = ?, mobile = ?, email = ?, address = ?, is_active = ? WHERE id = ?',
    b.name ?? existing.name,
    b.mobile ?? existing.mobile,
    b.email ?? existing.email,
    b.address ?? existing.address,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  res.json({ customer: await db.get('SELECT * FROM customers WHERE id = ?', id) });
}));

export default router;
