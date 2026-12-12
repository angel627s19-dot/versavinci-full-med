import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, createNotification, logAudit } from '../middleware/audit.js';

const router = Router();

router.get('/batches', requireAuth, requirePermission('stock', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { q = '', filter = 'all', days = 90 } = req.query;
  const today = new Date().toISOString().slice(0, 10);
  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + Number(days || 90));
  const futureStr = targetDate.toISOString().slice(0, 10);

  let sql = `
    SELECT b.*, m.name as medicine_name, m.medicine_code, m.barcode, m.generic_name, m.min_stock, m.rack_location,
           m.gst_rate, m.hsn_code, c.name as category_name, br.name as branch_name
    FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    LEFT JOIN categories c ON c.id = m.category_id
    LEFT JOIN branches br ON br.id = b.branch_id
    WHERE 1=1
  `;
  const params = [];

  if (q) {
    sql += ' AND (m.name LIKE ? OR m.medicine_code LIKE ? OR m.barcode LIKE ? OR b.batch_number LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  if (filter === 'expired') {
    sql += ' AND b.expiry_date < ? AND b.quantity > 0';
    params.push(today);
  } else if (filter === 'near_expiry') {
    sql += ' AND b.expiry_date >= ? AND b.expiry_date <= ? AND b.quantity > 0';
    params.push(today, futureStr);
  } else if (filter === 'damaged') {
    sql += ' AND b.damaged_quantity > 0';
  } else if (filter === 'sellable') {
    sql += ' AND b.expiry_date >= ? AND b.is_blocked = 0 AND b.quantity > 0';
    params.push(today);
  } else if (filter === 'out_of_stock') {
    sql += ' AND b.quantity = 0';
  }

  sql += ' ORDER BY b.expiry_date ASC, m.name ASC';
  const batches = await db.all(sql, ...params);

  const valuation = await db.get(`
    SELECT COALESCE(SUM(quantity * purchase_rate), 0) as purchase_value,
           COALESCE(SUM(quantity * selling_price), 0) as retail_value,
           COALESCE(SUM(CASE WHEN expiry_date < ? THEN quantity * purchase_rate ELSE 0 END), 0) as expired_value
    FROM medicine_batches WHERE quantity > 0
  `, today);

  const lowStockMedicines = await db.all(`
    SELECT m.id, m.medicine_code, m.name, m.min_stock, m.rack_location,
           COALESCE(SUM(CASE WHEN b.expiry_date >= ? AND b.is_blocked = 0 THEN b.quantity ELSE 0 END), 0) as available_stock
    FROM medicines m
    LEFT JOIN medicine_batches b ON b.medicine_id = m.id
    WHERE m.is_active = 1
    GROUP BY m.id
    HAVING available_stock <= m.min_stock
    ORDER BY available_stock ASC
  `, today);

  res.json({ batches, valuation, lowStockMedicines });
}));

router.post('/adjust', requireAuth, requirePermission('stock', 'add'), asyncHandler(async (req, res) => {
  const { batch_id, medicine_id, batch_number, expiry_date, txn_type, quantity, notes, purchase_rate, selling_price, mrp, branch_id = 1 } = req.body || {};
  const qty = Number(quantity || 0);
  if (!txn_type || qty <= 0) {
    return res.status(400).json({ error: 'Valid txn_type and positive quantity are required' });
  }

  const db = getDb();
  const result = await withTransaction(db, async (tx) => {
    let batch;
    if (batch_id) {
      batch = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', Number(batch_id));
      if (!batch) throw Object.assign(new Error('Batch not found'), { status: 404 });
    } else if (medicine_id && batch_number && expiry_date) {
      const med = await tx.get('SELECT * FROM medicines WHERE id = ?', Number(medicine_id));
      if (!med) throw Object.assign(new Error('Medicine not found'), { status: 404 });
      const existing = await tx.get('SELECT * FROM medicine_batches WHERE medicine_id = ? AND branch_id = ? AND batch_number = ?', med.id, Number(branch_id), batch_number);
      if (existing) {
        batch = existing;
      } else {
        const ins = await tx.run(`
          INSERT INTO medicine_batches (medicine_id, branch_id, batch_number, expiry_date, quantity, purchase_rate, selling_price, wholesale_price, mrp, units_per_pack)
          VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
        `, med.id, Number(branch_id), batch_number, expiry_date, Number(purchase_rate ?? med.purchase_price), Number(selling_price ?? med.selling_price), Number(med.wholesale_price || 0), Number(mrp ?? med.mrp), Number(med.units_per_pack || 10));
        batch = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', Number(ins.lastInsertRowid));
      }
    } else {
      throw Object.assign(new Error('Provide batch_id or (medicine_id, batch_number, expiry_date)'), { status: 400 });
    }

    let delta = 0;
    let damagedDelta = 0;
    if (txn_type === 'adjustment_in' || txn_type === 'stock_in') {
      delta = qty;
    } else if (['adjustment_out', 'stock_out', 'expired_remove', 'damaged'].includes(txn_type)) {
      if (batch.quantity < qty) {
        throw Object.assign(new Error(`Insufficient batch stock (${batch.quantity} available)`), { status: 400 });
      }
      delta = -qty;
      if (txn_type === 'damaged') damagedDelta = qty;
    } else {
      throw Object.assign(new Error('Unsupported stock adjustment type'), { status: 400 });
    }

    const newQty = batch.quantity + delta;
    const newDamaged = batch.damaged_quantity + damagedDelta;
    await tx.run('UPDATE medicine_batches SET quantity = ?, damaged_quantity = ? WHERE id = ?', newQty, newDamaged, batch.id);

    await tx.run(`
      INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'manual', ?, ?)
    `, batch.medicine_id, batch.id, batch.branch_id, txn_type, delta, newQty, notes || null, req.user.id);

    const med = await tx.get('SELECT name, min_stock FROM medicines WHERE id = ?', batch.medicine_id);
    if (newQty <= med.min_stock) {
      await createNotification(tx, { category: 'low_stock', title: 'Low Stock Alert', message: `${med.name} (Batch ${batch.batch_number}) stock is ${newQty}.` });
    }

    await logAudit(tx, { user: req.user, module: 'stock', action: txn_type, entityType: 'batch', entityId: batch.id, details: `${txn_type} qty=${qty} on ${batch.batch_number}` });
    return await tx.get('SELECT * FROM medicine_batches WHERE id = ?', batch.id);
  });

  res.json({ batch: result });
}));

router.post('/batches/:id/toggle-block', requireAuth, requirePermission('expiry', 'edit'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const batch = await db.get('SELECT * FROM medicine_batches WHERE id = ?', id);
  if (!batch) return res.status(404).json({ error: 'Batch not found' });
  const next = batch.is_blocked ? 0 : 1;
  await db.run('UPDATE medicine_batches SET is_blocked = ? WHERE id = ?', next, id);
  await logAudit(db, { user: req.user, module: 'expiry', action: next ? 'block_batch' : 'unblock_batch', entityType: 'batch', entityId: id, details: `Batch ${batch.batch_number}` });
  res.json({ batch: await db.get('SELECT * FROM medicine_batches WHERE id = ?', id) });
}));

router.post('/transfer', requireAuth, requirePermission('stock', 'edit'), asyncHandler(async (req, res) => {
  const { source_batch_id, target_branch_id, quantity, notes } = req.body || {};
  const qty = Number(quantity || 0);
  if (!source_batch_id || !target_branch_id || qty <= 0) {
    return res.status(400).json({ error: 'source_batch_id, target_branch_id, and positive quantity are required' });
  }
  const db = getDb();
  await withTransaction(db, async (tx) => {
    const src = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', Number(source_batch_id));
    if (!src) throw Object.assign(new Error('Source batch not found'), { status: 404 });
    if (src.quantity < qty) throw Object.assign(new Error('Insufficient stock for branch transfer'), { status: 400 });
    if (src.branch_id === Number(target_branch_id)) throw Object.assign(new Error('Target branch must differ from source branch'), { status: 400 });

    await tx.run('UPDATE medicine_batches SET quantity = quantity - ? WHERE id = ?', qty, src.id);
    const dest = await tx.get('SELECT * FROM medicine_batches WHERE medicine_id = ? AND branch_id = ? AND batch_number = ?', src.medicine_id, Number(target_branch_id), src.batch_number);
    if (dest) {
      await tx.run('UPDATE medicine_batches SET quantity = quantity + ? WHERE id = ?', qty, dest.id);
    } else {
      await tx.run(`
        INSERT INTO medicine_batches (medicine_id, branch_id, batch_number, mfg_date, expiry_date, quantity, purchase_rate, selling_price, wholesale_price, mrp, units_per_pack)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, src.medicine_id, Number(target_branch_id), src.batch_number, src.mfg_date, src.expiry_date, qty, src.purchase_rate, src.selling_price, src.wholesale_price, src.mrp, src.units_per_pack);
    }

    await tx.run(`
      INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, notes, created_by)
      VALUES (?, ?, ?, 'branch_transfer', ?, ?, 'transfer', ?, ?)
    `, src.medicine_id, src.id, src.branch_id, -qty, src.quantity - qty, notes || `Transferred to branch ${target_branch_id}`, req.user.id);

    await logAudit(tx, { user: req.user, module: 'stock', action: 'branch_transfer', entityType: 'batch', entityId: src.id, details: `Transferred ${qty} to branch ${target_branch_id}` });
  });
  res.json({ ok: true });
}));

router.get('/history', requireAuth, requirePermission('stock', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT st.*, m.name as medicine_name, m.medicine_code, b.batch_number, u.full_name as user_name
    FROM stock_transactions st
    JOIN medicines m ON m.id = st.medicine_id
    LEFT JOIN medicine_batches b ON b.id = st.batch_id
    LEFT JOIN users u ON u.id = st.created_by
    ORDER BY st.id DESC LIMIT 150
  `);
  res.json({ transactions: rows });
}));

export default router;
