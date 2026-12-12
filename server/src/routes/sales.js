import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, createNotification, logAudit, nextDocNumber } from '../middleware/audit.js';

const router = Router();

router.get('/', requireAuth, requirePermission('pos', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { q = '', mine, from, to } = req.query;
  let sql = `
    SELECT s.*, u.full_name as cashier_name
    FROM sales s
    LEFT JOIN users u ON u.id = s.created_by
    WHERE 1=1
  `;
  const params = [];
  if (mine === '1') {
    sql += ' AND s.created_by = ?';
    params.push(req.user.id);
  }
  if (q) {
    sql += ' AND (s.invoice_no LIKE ? OR s.customer_name LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }
  if (from) {
    sql += ' AND substr(s.sale_date, 1, 10) >= ?';
    params.push(from);
  }
  if (to) {
    sql += ' AND substr(s.sale_date, 1, 10) <= ?';
    params.push(to);
  }
  sql += ' ORDER BY s.id DESC LIMIT 200';
  res.json({ sales: await db.all(sql, ...params) });
}));

router.get('/pos/search', requireAuth, requirePermission('pos', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { q = '' } = req.query;
  const today = new Date().toISOString().slice(0, 10);

  const meds = await db.all(`
    SELECT m.id, m.medicine_code, m.barcode, m.name, m.generic_name, m.dosage_form, m.hsn_code,
           m.units_per_pack, m.selling_price, m.wholesale_price, m.custom_price, m.mrp, m.gst_rate, m.rack_location, m.is_prescription_required
    FROM medicines m
    WHERE m.is_active = 1
      AND (? = '' OR m.name LIKE ? OR m.generic_name LIKE ? OR m.medicine_code LIKE ? OR m.barcode = ?)
    ORDER BY m.name ASC LIMIT 40
  `, q, `%${q}%`, `%${q}%`, `%${q}%`, q);

  const results = [];
  for (const m of meds) {
    const batches = await db.all(`
      SELECT id, batch_number, expiry_date, quantity, units_per_pack, selling_price, wholesale_price, custom_price, mrp, is_blocked,
             CASE WHEN expiry_date < ? THEN 1 ELSE 0 END as is_expired
      FROM medicine_batches
      WHERE medicine_id = ? AND quantity > 0
      ORDER BY expiry_date ASC
    `, today, m.id);
    results.push({ ...m, batches });
  }

  res.json({ medicines: results });
}));

router.get('/:id', requireAuth, requirePermission('pos', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const sale = await db.get(`
    SELECT s.*, u.full_name as cashier_name, c.mobile as customer_mobile, c.address as customer_address
    FROM sales s
    LEFT JOIN users u ON u.id = s.created_by
    LEFT JOIN customers c ON c.id = s.customer_id
    WHERE s.id = ?
  `, id);
  if (!sale) return res.status(404).json({ error: 'Invoice not found' });

  const items = await db.all(`
    SELECT si.*, m.name as medicine_name, m.medicine_code, m.hsn_code
    FROM sale_items si
    JOIN medicines m ON m.id = si.medicine_id
    WHERE si.sale_id = ?
  `, id);
  const payments = await db.all("SELECT * FROM payments WHERE reference_type = 'sale' AND reference_id = ? ORDER BY id ASC", id);
  res.json({ sale, items, payments });
}));

const TIER_DISCOUNTS = {
  normal: 18,
  little_special: 20,
  more_special: 20.5,
};

router.post('/', requireAuth, requirePermission('pos', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!Array.isArray(b.items) || b.items.length === 0) {
    return res.status(400).json({ error: 'At least one medicine item is required' });
  }

  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const gstModeRow = await db.get("SELECT setting_value FROM settings WHERE setting_key = 'default_gst_mode'");
  const gstMode = b.gst_mode || gstModeRow?.setting_value || 'intra_state';
  const isOwner = req.user.panel_type === 'admin' || req.user.panel_type === 'super_admin';
  const saleType = ['retail', 'wholesale', 'custom'].includes(b.sale_type) ? b.sale_type : 'retail';
  const customerTier = ['normal', 'little_special', 'more_special', 'custom'].includes(b.customer_tier)
    ? b.customer_tier
    : (b.discount_percent !== undefined ? 'custom' : 'normal');
  const billDiscPct = customerTier in TIER_DISCOUNTS ? TIER_DISCOUNTS[customerTier] : Number(b.discount_percent || 0);
  const tierTaxRate = b.tax_rate !== undefined ? Number(b.tax_rate) : (customerTier === 'custom' ? null : 5);

  const result = await withTransaction(db, async (tx) => {
    let customerName = b.customer_name || 'Walk-in Customer';
    const customerId = b.customer_id ? Number(b.customer_id) : null;
    if (customerId) {
      const cust = await tx.get('SELECT * FROM customers WHERE id = ?', customerId);
      if (!cust) throw Object.assign(new Error('Selected customer not found'), { status: 404 });
      customerName = cust.name;
    }

    let subtotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    const processed = [];

    for (const item of b.items) {
      const qty = Number(item.quantity || 0);
      if (!item.batch_id || qty <= 0) {
        throw Object.assign(new Error('Each sale item must include a valid batch_id and quantity > 0'), { status: 400 });
      }
      const batch = await tx.get(`
        SELECT b.*, m.name as medicine_name, m.min_stock, m.gst_rate as default_gst,
               m.wholesale_price as med_wholesale_price, m.custom_price as med_custom_price
        FROM medicine_batches b
        JOIN medicines m ON m.id = b.medicine_id
        WHERE b.id = ?
      `, Number(item.batch_id));

      if (!batch) throw Object.assign(new Error('Batch not found'), { status: 404 });
      if (batch.expiry_date < today) {
        throw Object.assign(new Error(`Blocked: Batch ${batch.batch_number} of ${batch.medicine_name} expired on ${batch.expiry_date}`), { status: 400 });
      }
      if (batch.is_blocked) {
        throw Object.assign(new Error(`Blocked: Batch ${batch.batch_number} of ${batch.medicine_name} is blocked from sale`), { status: 400 });
      }
      if (qty > batch.quantity) {
        throw Object.assign(new Error(`Insufficient stock for ${batch.medicine_name} (${batch.batch_number}): requested ${qty}, available ${batch.quantity}`), { status: 400 });
      }

      const priceMode = ['retail', 'wholesale', 'custom'].includes(item.price_mode) ? item.price_mode : saleType;
      let unitPrice;
      if (priceMode === 'wholesale') {
        unitPrice = Number(batch.wholesale_price > 0 ? batch.wholesale_price : (batch.med_wholesale_price > 0 ? batch.med_wholesale_price : batch.selling_price));
      } else if (priceMode === 'custom') {
        const ownerFixedCustom = batch.custom_price ?? batch.med_custom_price;
        if (item.unit_price !== undefined && item.unit_price !== null) {
          if (!isOwner && Number(item.unit_price) !== Number(ownerFixedCustom)) {
            throw Object.assign(new Error('Only Owner/Admin can enter a custom per-piece price'), { status: 403 });
          }
          unitPrice = Number(item.unit_price);
        } else if (ownerFixedCustom !== null && ownerFixedCustom !== undefined) {
          unitPrice = Number(ownerFixedCustom);
        } else {
          unitPrice = Number(batch.selling_price);
        }
      } else {
        unitPrice = Number(isOwner && item.unit_price !== undefined ? item.unit_price : batch.selling_price);
      }

      const itemDiscPct = Number(item.discount_percent || 0);
      const gstRate = tierTaxRate !== null ? tierTaxRate : Number(item.gst_rate ?? batch.default_gst ?? 5);

      const lineBase = qty * unitPrice * (1 - itemDiscPct / 100);
      const lineTax = lineBase * (gstRate / 100);
      const cgst = gstMode === 'inter_state' ? 0 : lineTax / 2;
      const sgst = gstMode === 'inter_state' ? 0 : lineTax / 2;
      const igst = gstMode === 'inter_state' ? lineTax : 0;

      subtotal += lineBase;
      totalCgst += cgst;
      totalSgst += sgst;
      totalIgst += igst;

      processed.push({
        batch,
        qty,
        priceMode,
        unitPrice,
        itemDiscPct,
        gstRate,
        cgst: Number(cgst.toFixed(2)),
        sgst: Number(sgst.toFixed(2)),
        igst: Number(igst.toFixed(2)),
        tax: Number(lineTax.toFixed(2)),
        lineTotal: Number((lineBase + lineTax).toFixed(2)),
      });
    }

    const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
    const billDiscAmt = round2(subtotal * (billDiscPct / 100));
    const taxableValue = Math.max(0, round2(subtotal - billDiscAmt));
    const scaleFactor = subtotal > 0 ? Math.max(0, (subtotal - billDiscAmt) / subtotal) : 1;

    const totalTax = tierTaxRate !== null
      ? round2(taxableValue * (tierTaxRate / 100))
      : round2((totalCgst + totalSgst + totalIgst) * scaleFactor);
    const adjIgst = gstMode === 'inter_state' ? totalTax : 0;
    const intraTax = round2(totalTax - adjIgst);
    const adjCgst = round2(intraTax / 2);
    const adjSgst = round2(intraTax - adjCgst);
    const exactTotal = taxableValue + totalTax;
    const grandTotal = round2(exactTotal);
    const roundOff = 0;

    const splitPayments = Array.isArray(b.split_payments) && b.split_payments.length > 0 ? b.split_payments : null;
    let paidAmount = splitPayments
      ? splitPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0)
      : Number(b.paid_amount ?? grandTotal);
    paidAmount = Math.max(0, Math.min(grandTotal, Number(paidAmount.toFixed(2))));
    const dueAmount = Number((grandTotal - paidAmount).toFixed(2));

    if (dueAmount > 0 && !customerId) {
      throw Object.assign(new Error('Customer selection is required for partial/due invoices'), { status: 400 });
    }

    const paymentStatus = dueAmount === 0 ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
    const paymentMode = splitPayments && splitPayments.length > 1 ? 'split' : (splitPayments?.[0]?.payment_mode || b.payment_mode || 'cash');
    const invoiceNo = await nextDocNumber(tx, 'invoice_prefix', 'INV-2026-', 'sales', 'invoice_no');
    const saleDate = new Date().toISOString().replace('T', ' ').slice(0, 19);

    const sInfo = await tx.run(`
      INSERT INTO sales (invoice_no, customer_id, customer_name, branch_id, sale_date, sale_type, customer_tier, subtotal, discount_percent, discount_amount, cgst_amount, sgst_amount, igst_amount, tax_amount, round_off, grand_total, paid_amount, due_amount, payment_mode, payment_status, status, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)
    `,
      invoiceNo,
      customerId,
      customerName,
      req.user.branch_id || 1,
      saleDate,
      saleType,
      customerTier,
      Number(subtotal.toFixed(2)),
      billDiscPct,
      billDiscAmt,
      adjCgst,
      adjSgst,
      adjIgst,
      totalTax,
      roundOff,
      grandTotal,
      paidAmount,
      dueAmount,
      paymentMode,
      paymentStatus,
      req.user.id
    );
    const saleId = Number(sInfo.lastInsertRowid);

    for (const p of processed) {
      await tx.run(`
        INSERT INTO sale_items (sale_id, medicine_id, batch_id, batch_number, expiry_date, quantity, price_mode, unit_price, mrp, purchase_rate, discount_percent, gst_rate, cgst_amount, sgst_amount, igst_amount, tax_amount, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        saleId,
        p.batch.medicine_id,
        p.batch.id,
        p.batch.batch_number,
        p.batch.expiry_date,
        p.qty,
        p.priceMode,
        p.unitPrice,
        p.batch.mrp,
        p.batch.purchase_rate,
        p.itemDiscPct,
        p.gstRate,
        p.cgst,
        p.sgst,
        p.igst,
        p.tax,
        p.lineTotal
      );

      const nextQty = p.batch.quantity - p.qty;
      await tx.run('UPDATE medicine_batches SET quantity = ? WHERE id = ?', nextQty, p.batch.id);
      await tx.run(`
        INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
        VALUES (?, ?, ?, 'sale_out', ?, ?, 'sale', ?, ?, ?)
      `, p.batch.medicine_id, p.batch.id, p.batch.branch_id, -p.qty, nextQty, saleId, `Sold via ${invoiceNo}`, req.user.id);

      if (nextQty <= p.batch.min_stock) {
        await createNotification(tx, {
          category: 'low_stock',
          title: 'Low Stock Alert',
          message: `${p.batch.medicine_name} (${p.batch.batch_number}) dropped to ${nextQty} units.`,
        });
      }
    }

    if (customerId && dueAmount > 0) {
      await tx.run('UPDATE customers SET current_due = current_due + ? WHERE id = ?', dueAmount, customerId);
    }

    const paymentsToRecord = splitPayments || (paidAmount > 0 ? [{ payment_mode: paymentMode, amount: paidAmount, transaction_ref: b.transaction_ref }] : []);
    for (const pay of paymentsToRecord) {
      const amt = Number(pay.amount || 0);
      if (amt <= 0) continue;
      const rcpNo = await nextDocNumber(tx, 'receipt_prefix', 'RCP-2026-', 'payments', 'receipt_no');
      await tx.run(`
        INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, transaction_ref, payment_date, notes, created_by)
        VALUES (?, 'customer', ?, 'sale', ?, 'in', ?, ?, ?, ?, ?, ?)
      `, rcpNo, customerId, saleId, pay.payment_mode || 'cash', amt, pay.transaction_ref || null, today, `POS payment for ${invoiceNo}`, req.user.id);
    }

    await logAudit(tx, { user: req.user, module: 'pos', action: 'create_sale', entityType: 'sale', entityId: saleId, details: `${invoiceNo} Total ₹${grandTotal}` });
    return await tx.get('SELECT * FROM sales WHERE id = ?', saleId);
  });

  res.status(201).json({ sale: result });
}));

router.post('/:id/void', requireAuth, requirePermission('sales_cancel', 'approve'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { reason } = req.body || {};
  const voided = await withTransaction(db, async (tx) => {
    const sale = await tx.get('SELECT * FROM sales WHERE id = ?', id);
    if (!sale) throw Object.assign(new Error('Sale not found'), { status: 404 });
    if (sale.status === 'voided') throw Object.assign(new Error('Invoice is already voided'), { status: 400 });

    const items = await tx.all('SELECT * FROM sale_items WHERE sale_id = ?', id);
    for (const it of items) {
      await tx.run('UPDATE medicine_batches SET quantity = quantity + ? WHERE id = ?', it.quantity, it.batch_id);
      const b = await tx.get('SELECT quantity, branch_id FROM medicine_batches WHERE id = ?', it.batch_id);
      await tx.run(`
        INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
        VALUES (?, ?, ?, 'sale_void_in', ?, ?, 'sale', ?, ?, ?)
      `, it.medicine_id, it.batch_id, b.branch_id, it.quantity, b.quantity, id, `Voided ${sale.invoice_no}`, req.user.id);
    }

    if (sale.customer_id && sale.due_amount > 0) {
      await tx.run('UPDATE customers SET current_due = MAX(0, current_due - ?) WHERE id = ?', sale.due_amount, sale.customer_id);
    }

    if (sale.paid_amount > 0) {
      const rcpNo = await nextDocNumber(tx, 'rev_prefix', 'REV-2026-', 'payments', 'receipt_no');
      await tx.run(`
        INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, payment_date, notes, is_reversal, created_by)
        VALUES (?, 'customer', ?, 'sale', ?, 'out', ?, ?, ?, ?, 1, ?)
      `, rcpNo, sale.customer_id, id, sale.payment_mode === 'split' ? 'cash' : sale.payment_mode, sale.paid_amount, new Date().toISOString().slice(0, 10), `Reversal for voided ${sale.invoice_no}`, req.user.id);
    }

    await tx.run(`
      UPDATE sales SET status = 'voided', payment_status = 'voided', void_reason = ?, voided_by = ?, voided_at = datetime('now') WHERE id = ?
    `, reason || 'Cancelled by authorized user', req.user.id, id);

    await logAudit(tx, { user: req.user, module: 'pos', action: 'void_invoice', entityType: 'sale', entityId: id, details: `Voided ${sale.invoice_no}: ${reason || ''}` });
    return await tx.get('SELECT * FROM sales WHERE id = ?', id);
  });

  res.json({ sale: voided });
}));

// --- SALES RETURNS ---
router.get('/returns/list', requireAuth, requirePermission('sales_returns', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT sr.*, s.invoice_no, s.customer_name, u.full_name as created_by_name
    FROM sales_returns sr
    JOIN sales s ON s.id = sr.sale_id
    LEFT JOIN users u ON u.id = sr.created_by
    ORDER BY sr.id DESC
  `);
  res.json({ returns: rows });
}));

router.post('/returns', requireAuth, requirePermission('sales_returns', 'add'), asyncHandler(async (req, res) => {
  const { sale_id, items, reason, condition_status = 'sellable', refund_mode = 'cash' } = req.body || {};
  if (!sale_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'sale_id and return items are required' });
  }
  const db = getDb();
  const canApprove = req.user.role_name === 'Admin' || req.user.role_name === 'Super Admin' || Boolean(req.user.permissions?.sales_returns?.approve);

  const created = await withTransaction(db, async (tx) => {
    const sale = await tx.get('SELECT * FROM sales WHERE id = ?', Number(sale_id));
    if (!sale) throw Object.assign(new Error('Original sale invoice not found'), { status: 404 });
    if (sale.status === 'voided') throw Object.assign(new Error('Cannot return items from a voided invoice'), { status: 400 });

    let refundAmount = 0;
    const validItems = [];
    for (const it of items) {
      const si = await tx.get('SELECT * FROM sale_items WHERE sale_id = ? AND batch_id = ?', sale.id, Number(it.batch_id));
      const qty = Number(it.quantity || 0);
      if (!si || qty <= 0 || qty > si.quantity) {
        throw Object.assign(new Error('Invalid return quantity or batch not found on original invoice'), { status: 400 });
      }
      const lineRefund = Number(((si.line_total / si.quantity) * qty).toFixed(2));
      refundAmount += lineRefund;
      validItems.push({ si, qty, lineRefund });
    }

    const retNo = await nextDocNumber(tx, 'sret_prefix', 'SRET-2026-', 'sales_returns', 'return_no');
    const status = canApprove ? 'approved' : 'pending';
    const rInfo = await tx.run(`
      INSERT INTO sales_returns (return_no, sale_id, customer_id, return_date, reason, condition_status, refund_amount, refund_mode, status, created_by, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, retNo, sale.id, sale.customer_id, new Date().toISOString().slice(0, 10), reason || null, condition_status, Number(refundAmount.toFixed(2)), refund_mode, status, req.user.id, canApprove ? req.user.id : null);
    const retId = Number(rInfo.lastInsertRowid);

    for (const v of validItems) {
      await tx.run('INSERT INTO sales_return_items (sales_return_id, sale_item_id, medicine_id, batch_id, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)',
        retId, v.si.id, v.si.medicine_id, v.si.batch_id, v.qty, v.si.unit_price, v.lineRefund
      );
      if (canApprove && condition_status === 'sellable') {
        await tx.run('UPDATE medicine_batches SET quantity = quantity + ? WHERE id = ?', v.qty, v.si.batch_id);
        const batch = await tx.get('SELECT quantity, branch_id FROM medicine_batches WHERE id = ?', v.si.batch_id);
        await tx.run(`
          INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
          VALUES (?, ?, ?, 'sales_return_in', ?, ?, 'sales_return', ?, ?, ?)
        `, v.si.medicine_id, v.si.batch_id, batch.branch_id, v.qty, batch.quantity, retId, `Sales return (${retNo})`, req.user.id);
      } else if (canApprove && condition_status !== 'sellable') {
        await tx.run('UPDATE medicine_batches SET damaged_quantity = damaged_quantity + ? WHERE id = ?', v.qty, v.si.batch_id);
      }
    }

    if (canApprove && refundAmount > 0) {
      const rcpNo = await nextDocNumber(tx, 'ref_prefix', 'REF-2026-', 'payments', 'receipt_no');
      await tx.run(`
        INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, payment_date, notes, created_by)
        VALUES (?, 'customer', ?, 'sales_return', ?, 'out', ?, ?, ?, ?, ?)
      `, rcpNo, sale.customer_id, retId, refund_mode, Number(refundAmount.toFixed(2)), new Date().toISOString().slice(0, 10), `Refund for ${retNo}`, req.user.id);
    }

    if (!canApprove) {
      await createNotification(tx, {
        category: 'sale',
        title: 'Sales Return Approval Needed',
        message: `Return ${retNo} for ${sale.invoice_no} (₹${refundAmount.toFixed(2)}) awaiting approval.`,
      });
    }

    await logAudit(tx, { user: req.user, module: 'sales_returns', action: 'create', entityType: 'sales_return', entityId: retId, details: `${retNo} (${status})` });
    return await tx.get('SELECT * FROM sales_returns WHERE id = ?', retId);
  });

  res.status(201).json({ salesReturn: created });
}));

router.post('/returns/:id/approve', requireAuth, requirePermission('sales_returns', 'approve'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const { condition_status } = req.body || {};

  const updated = await withTransaction(db, async (tx) => {
    const sr = await tx.get('SELECT * FROM sales_returns WHERE id = ?', id);
    if (!sr) throw Object.assign(new Error('Sales return not found'), { status: 404 });
    if (sr.status === 'approved') throw Object.assign(new Error('Already approved'), { status: 400 });

    const finalCond = condition_status || sr.condition_status || 'sellable';
    const items = await tx.all('SELECT * FROM sales_return_items WHERE sales_return_id = ?', id);
    for (const it of items) {
      if (finalCond === 'sellable') {
        await tx.run('UPDATE medicine_batches SET quantity = quantity + ? WHERE id = ?', it.quantity, it.batch_id);
        const batch = await tx.get('SELECT quantity, branch_id FROM medicine_batches WHERE id = ?', it.batch_id);
        await tx.run(`
          INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
          VALUES (?, ?, ?, 'sales_return_in', ?, ?, 'sales_return', ?, ?, ?)
        `, it.medicine_id, it.batch_id, batch.branch_id, it.quantity, batch.quantity, id, `Approved return ${sr.return_no}`, req.user.id);
      } else {
        await tx.run('UPDATE medicine_batches SET damaged_quantity = damaged_quantity + ? WHERE id = ?', it.quantity, it.batch_id);
      }
    }

    const rcpNo = await nextDocNumber(tx, 'ref_prefix', 'REF-2026-', 'payments', 'receipt_no');
    await tx.run(`
      INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, payment_date, notes, created_by)
      VALUES (?, 'customer', ?, 'sales_return', ?, 'out', ?, ?, ?, ?, ?)
    `, rcpNo, sr.customer_id, id, sr.refund_mode, sr.refund_amount, new Date().toISOString().slice(0, 10), `Refund for ${sr.return_no}`, req.user.id);

    await tx.run("UPDATE sales_returns SET status = 'approved', condition_status = ?, approved_by = ? WHERE id = ?", finalCond, req.user.id, id);
    await logAudit(tx, { user: req.user, module: 'sales_returns', action: 'approve', entityType: 'sales_return', entityId: id, details: `Approved ${sr.return_no}` });
    return await tx.get('SELECT * FROM sales_returns WHERE id = ?', id);
  });
  res.json({ salesReturn: updated });
}));

export default router;
