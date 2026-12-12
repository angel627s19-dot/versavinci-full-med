import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logAudit, nextDocNumber } from '../middleware/audit.js';
import { upload } from '../middleware/upload.js';

const router = Router();

// --- PAYMENTS ---
router.get('/payments', requireAuth, requirePermission('payments', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { party_type, mode } = req.query;
  let sql = `
    SELECT p.*, u.full_name as collected_by,
      CASE
        WHEN p.party_type = 'customer' THEN (SELECT name FROM customers c WHERE c.id = p.party_id)
        WHEN p.party_type = 'supplier' THEN (SELECT name FROM suppliers s WHERE s.id = p.party_id)
        ELSE 'Walk-in'
      END as party_name
    FROM payments p
    LEFT JOIN users u ON u.id = p.created_by
    WHERE 1=1
  `;
  const params = [];
  if (party_type) {
    sql += ' AND p.party_type = ?';
    params.push(party_type);
  }
  if (mode) {
    sql += ' AND p.payment_mode = ?';
    params.push(mode);
  }
  sql += ' ORDER BY p.id DESC LIMIT 200';
  const payments = await db.all(sql, ...params);

  const today = new Date().toISOString().slice(0, 10);
  const dailyCash = await db.get(`
    SELECT
      COALESCE(SUM(CASE WHEN payment_direction = 'in' AND payment_mode = 'cash' THEN amount ELSE 0 END), 0) as cash_in,
      COALESCE(SUM(CASE WHEN payment_direction = 'out' AND payment_mode = 'cash' THEN amount ELSE 0 END), 0) as cash_out,
      COALESCE(SUM(CASE WHEN payment_direction = 'in' AND payment_mode = 'upi' THEN amount ELSE 0 END), 0) as upi_in,
      COALESCE(SUM(CASE WHEN payment_direction = 'in' AND payment_mode = 'card' THEN amount ELSE 0 END), 0) as card_in,
      COALESCE(SUM(CASE WHEN payment_direction = 'in' AND payment_mode = 'bank' THEN amount ELSE 0 END), 0) as bank_in
    FROM payments
    WHERE payment_date = ?
  `, today);

  res.json({ payments, dailyCash });
}));

router.post('/payments', requireAuth, requirePermission('payments', 'add'), asyncHandler(async (req, res) => {
  const { party_type, party_id, payment_mode = 'cash', amount, transaction_ref, payment_date, notes, reference_type, reference_id } = req.body || {};
  const amt = Number(amount || 0);
  if (!['customer', 'supplier'].includes(party_type) || !party_id || amt <= 0) {
    return res.status(400).json({ error: 'party_type (customer|supplier), party_id, and positive amount are required' });
  }
  if (party_type === 'supplier' && req.user.role_name === 'Cashier') {
    return res.status(403).json({ error: 'Cashiers can only collect customer payments' });
  }

  const db = getDb();
  const created = await withTransaction(db, async (tx) => {
    const direction = party_type === 'customer' ? 'in' : 'out';
    const prefix = direction === 'in' ? 'RCP-2026-' : 'PAY-2026-';
    const receiptNo = await nextDocNumber(tx, direction === 'in' ? 'rcp_prefix' : 'pay_prefix', prefix, 'payments', 'receipt_no');
    const pDate = payment_date || new Date().toISOString().slice(0, 10);

    if (party_type === 'customer') {
      const cust = await tx.get('SELECT * FROM customers WHERE id = ?', Number(party_id));
      if (!cust) throw Object.assign(new Error('Customer not found'), { status: 404 });
      await tx.run('UPDATE customers SET current_due = MAX(0, current_due - ?) WHERE id = ?', amt, cust.id);
      if (reference_type === 'sale' && reference_id) {
        await tx.run(`
          UPDATE sales SET
            paid_amount = MIN(grand_total, paid_amount + ?),
            due_amount = MAX(0, due_amount - ?),
            payment_status = CASE WHEN MAX(0, due_amount - ?) = 0 THEN 'paid' ELSE 'partial' END
          WHERE id = ?
        `, amt, amt, amt, Number(reference_id));
      }
    } else {
      const sup = await tx.get('SELECT * FROM suppliers WHERE id = ?', Number(party_id));
      if (!sup) throw Object.assign(new Error('Supplier not found'), { status: 404 });
      await tx.run('UPDATE suppliers SET current_balance = MAX(0, current_balance - ?) WHERE id = ?', amt, sup.id);
      if (reference_type === 'purchase' && reference_id) {
        await tx.run(`
          UPDATE purchases SET
            paid_amount = MIN(total_amount, paid_amount + ?),
            balance_amount = MAX(0, balance_amount - ?)
          WHERE id = ?
        `, amt, amt, Number(reference_id));
      }
    }

    const info = await tx.run(`
      INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, transaction_ref, payment_date, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, receiptNo, party_type, Number(party_id), reference_type || 'due_collection', reference_id ? Number(reference_id) : null, direction, payment_mode, amt, transaction_ref || null, pDate, notes || null, req.user.id);

    await logAudit(tx, { user: req.user, module: 'payments', action: 'create', entityType: 'payment', entityId: info.lastInsertRowid, details: `${receiptNo} ${party_type} ₹${amt}` });
    return await tx.get('SELECT * FROM payments WHERE id = ?', Number(info.lastInsertRowid));
  });

  res.status(201).json({ payment: created });
}));

// --- EXPENSES ---
router.get('/expenses', requireAuth, requirePermission('expenses', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT e.*, u.full_name as created_by_name
    FROM expenses e LEFT JOIN users u ON u.id = e.created_by
    ORDER BY e.expense_date DESC, e.id DESC
  `);
  res.json({ expenses: rows });
}));

router.post('/expenses', requireAuth, requirePermission('expenses', 'add'), upload.single('receipt'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  const amount = Number(b.amount || 0);
  if (!b.category || amount <= 0) {
    return res.status(400).json({ error: 'Category and positive amount are required' });
  }
  const db = getDb();
  const receiptUrl = req.file ? `/uploads/${req.file.filename}` : null;
  const info = await db.run(`
    INSERT INTO expenses (category, expense_date, amount, payment_mode, payee, description, receipt_url, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, b.category, b.expense_date || new Date().toISOString().slice(0, 10), amount, b.payment_mode || 'cash', b.payee || null, b.description || null, receiptUrl, req.user.id);
  await logAudit(db, { user: req.user, module: 'expenses', action: 'create', entityType: 'expense', entityId: info.lastInsertRowid, details: `${b.category} ₹${amount}` });
  res.status(201).json({ expense: await db.get('SELECT * FROM expenses WHERE id = ?', Number(info.lastInsertRowid)) });
}));

// --- GST & TAX SUMMARY ---
router.get('/gst/summary', requireAuth, requirePermission('gst', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { from, to } = req.query;
  const dateFilterSale = from && to ? 'AND substr(s.sale_date, 1, 10) BETWEEN ? AND ?' : '';
  const dateFilterPur = from && to ? 'AND p.purchase_date BETWEEN ? AND ?' : '';
  const args = from && to ? [from, to] : [];

  const salesTax = await db.all(`
    SELECT m.hsn_code, si.gst_rate,
           COALESCE(SUM(si.quantity * si.unit_price * (1 - si.discount_percent / 100)), 0) as taxable_value,
           COALESCE(SUM(si.cgst_amount), 0) as cgst,
           COALESCE(SUM(si.sgst_amount), 0) as sgst,
           COALESCE(SUM(si.igst_amount), 0) as igst,
           COALESCE(SUM(si.tax_amount), 0) as total_tax
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    JOIN medicines m ON m.id = si.medicine_id
    WHERE s.status = 'completed' ${dateFilterSale}
    GROUP BY m.hsn_code, si.gst_rate
    ORDER BY si.gst_rate ASC
  `, ...args);

  const purchaseTax = await db.all(`
    SELECT pi.gst_rate,
           COALESCE(SUM(pi.quantity * pi.purchase_rate * (1 - pi.discount_percent / 100)), 0) as taxable_value,
           COALESCE(SUM(pi.tax_amount), 0) as input_tax
    FROM purchase_items pi
    JOIN purchases p ON p.id = pi.purchase_id
    WHERE p.status = 'received' ${dateFilterPur}
    GROUP BY pi.gst_rate
  `, ...args);

  const modeRow = await db.get("SELECT setting_value FROM settings WHERE setting_key = 'default_gst_mode'");
  const gstinRow = await db.get("SELECT setting_value FROM settings WHERE setting_key = 'store_gstin'");

  res.json({
    gstMode: modeRow?.setting_value || 'intra_state',
    gstin: gstinRow?.setting_value || '',
    salesTax,
    purchaseTax,
  });
}));

export default router;
