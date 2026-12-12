import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, createNotification, logAudit, nextDocNumber } from '../middleware/audit.js';
import { upload } from '../middleware/upload.js';

const router = Router();

async function applyPurchaseStock(tx, purchaseId, userId) {
  const items = await tx.all('SELECT * FROM purchase_items WHERE purchase_id = ?', purchaseId);
  const purchase = await tx.get('SELECT * FROM purchases WHERE id = ?', purchaseId);
  for (const item of items) {
    const med = await tx.get('SELECT units_per_pack, selling_price, wholesale_price, custom_price, mrp FROM medicines WHERE id = ?', item.medicine_id);
    const totalQty = Number(item.quantity) + Number(item.free_quantity || 0);
    const unitRetail = Number(item.selling_price || med?.selling_price || item.mrp);
    const unitWholesale = Number(item.wholesale_price || med?.wholesale_price || 0);
    const unitCustom = item.custom_price ?? med?.custom_price ?? null;
    const unitsPerPack = Number(item.units_per_pack || med?.units_per_pack || 10);

    let batch = await tx.get('SELECT * FROM medicine_batches WHERE medicine_id = ? AND branch_id = ? AND batch_number = ?',
      item.medicine_id, purchase.branch_id || 1, item.batch_number
    );
    if (batch) {
      await tx.run(`
        UPDATE medicine_batches SET
          quantity = quantity + ?, purchase_rate = ?, mrp = ?, selling_price = ?,
          wholesale_price = CASE WHEN ? > 0 THEN ? ELSE wholesale_price END,
          custom_price = COALESCE(?, custom_price),
          units_per_pack = ?,
          pack_purchase_rate = ?, pack_retail_price = ?, pack_wholesale_price = ?, pack_mrp = ?,
          expiry_date = ?
        WHERE id = ?
      `,
        totalQty, item.purchase_rate, item.mrp, unitRetail,
        unitWholesale, unitWholesale, unitCustom, unitsPerPack,
        item.pack_rate || Number((item.purchase_rate * unitsPerPack).toFixed(2)),
        item.pack_retail_price || Number((unitRetail * unitsPerPack).toFixed(2)),
        item.pack_wholesale_price || Number((unitWholesale * unitsPerPack).toFixed(2)),
        item.pack_mrp || Number((item.mrp * unitsPerPack).toFixed(2)),
        item.expiry_date, batch.id
      );
      batch = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', batch.id);
    } else {
      const ins = await tx.run(`
        INSERT INTO medicine_batches (
          medicine_id, branch_id, batch_number, mfg_date, expiry_date, quantity,
          purchase_rate, selling_price, wholesale_price, custom_price, mrp, units_per_pack,
          pack_purchase_rate, pack_retail_price, pack_wholesale_price, pack_mrp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        item.medicine_id,
        purchase.branch_id || 1,
        item.batch_number,
        item.mfg_date || null,
        item.expiry_date,
        totalQty,
        item.purchase_rate,
        unitRetail,
        unitWholesale,
        unitCustom,
        item.mrp,
        unitsPerPack,
        item.pack_rate || Number((item.purchase_rate * unitsPerPack).toFixed(2)),
        item.pack_retail_price || Number((unitRetail * unitsPerPack).toFixed(2)),
        item.pack_wholesale_price || Number((unitWholesale * unitsPerPack).toFixed(2)),
        item.pack_mrp || Number((item.mrp * unitsPerPack).toFixed(2))
      );
      batch = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', Number(ins.lastInsertRowid));
    }

    await tx.run('UPDATE purchase_items SET batch_id = ? WHERE id = ?', batch.id, item.id);
    await tx.run(`
      INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
      VALUES (?, ?, ?, 'purchase_in', ?, ?, 'purchase', ?, ?, ?)
    `, item.medicine_id, batch.id, purchase.branch_id || 1, totalQty, batch.quantity, purchaseId, `Received ${purchase.purchase_invoice_no} (${totalQty} pcs unified stock)`, userId);
  }
}

router.get('/', requireAuth, requirePermission('purchases', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT p.*, s.name as supplier_name, u.full_name as created_by_name
    FROM purchases p
    JOIN suppliers s ON s.id = p.supplier_id
    LEFT JOIN users u ON u.id = p.created_by
    ORDER BY p.id DESC
  `);
  res.json({ purchases: rows });
}));

router.get('/:id', requireAuth, requirePermission('purchases', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const purchase = await db.get(`
    SELECT p.*, s.name as supplier_name, s.gst_number as supplier_gst, s.address as supplier_address
    FROM purchases p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?
  `, Number(req.params.id));
  if (!purchase) return res.status(404).json({ error: 'Purchase not found' });
  const items = await db.all(`
    SELECT pi.*, m.name as medicine_name, m.medicine_code
    FROM purchase_items pi JOIN medicines m ON m.id = pi.medicine_id WHERE pi.purchase_id = ?
  `, purchase.id);
  res.json({ purchase, items });
}));

router.post('/', requireAuth, requirePermission('purchases', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.supplier_id || !Array.isArray(b.items) || b.items.length === 0) {
    return res.status(400).json({ error: 'Supplier and at least one medicine item are required' });
  }

  const db = getDb();
  const canApprove = req.user.role_name === 'Admin' || req.user.role_name === 'Super Admin' || Boolean(req.user.permissions?.purchase_approval?.approve);
  const requestedStatus = b.status === 'pending_approval' || !canApprove ? 'pending_approval' : (b.status === 'ordered' ? 'ordered' : 'received');

  const created = await withTransaction(db, async (tx) => {
    const supplier = await tx.get('SELECT * FROM suppliers WHERE id = ?', Number(b.supplier_id));
    if (!supplier) throw Object.assign(new Error('Supplier not found'), { status: 404 });

    const invoiceNo = await nextDocNumber(tx, 'purchase_prefix', 'PUR-2026-', 'purchases', 'purchase_invoice_no');
    const purchaseDate = b.purchase_date || new Date().toISOString().slice(0, 10);

    let subtotal = 0;
    let totalTax = 0;
    const computedItems = [];
    const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

    for (const item of b.items) {
      const med = await tx.get('SELECT * FROM medicines WHERE id = ?', Number(item.medicine_id));
      if (!med) {
        throw Object.assign(new Error('Medicine not found in purchase item'), { status: 404 });
      }
      const unitsPerPack = Math.max(1, Number(item.units_per_pack || med.units_per_pack || 1));
      const packQty = Number(item.pack_quantity || 0);
      const packRate = Number(item.pack_rate || 0);
      const isPackMode = packQty > 0;

      const qty = isPackMode ? Math.round(packQty * unitsPerPack) : Number(item.quantity || 0);
      const freeQty = isPackMode ? Math.round(Number(item.free_quantity || 0) * unitsPerPack) : Number(item.free_quantity || 0);
      const unitRate = isPackMode
        ? round2((packRate || Number(item.purchase_rate || 0)) / unitsPerPack)
        : Number(item.purchase_rate || 0);

      const packMrp = Number(item.pack_mrp || 0);
      const packRetail = Number(item.pack_retail_price || 0);
      const packWholesale = Number(item.pack_wholesale_price || 0);

      const unitMrp = packMrp > 0 ? round2(packMrp / unitsPerPack) : Number(item.mrp || med.mrp || unitRate);
      const unitRetail = packRetail > 0 ? round2(packRetail / unitsPerPack) : Number(item.selling_price || med.selling_price || unitMrp);
      const unitWholesale = packWholesale > 0 ? round2(packWholesale / unitsPerPack) : Number(item.wholesale_price ?? med.wholesale_price ?? 0);

      const discPct = Number(item.discount_percent || 0);
      const gstRate = Number(item.gst_rate ?? med.gst_rate ?? 5);
      if (!item.batch_number || !item.expiry_date || qty <= 0) {
        throw Object.assign(new Error('Each purchase item requires medicine_id, batch_number, expiry_date, and quantity > 0'), { status: 400 });
      }
      const base = isPackMode
        ? packQty * (packRate || Number(item.purchase_rate || 0)) * (1 - discPct / 100)
        : qty * unitRate * (1 - discPct / 100);
      const tax = base * (gstRate / 100);
      const lineTotal = base + tax;
      subtotal += base;
      totalTax += tax;
      computedItems.push({
        ...item,
        qty,
        freeQty,
        packQty,
        unitsPerPack,
        packRate: packRate || round2(unitRate * unitsPerPack),
        packMrp: packMrp || round2(unitMrp * unitsPerPack),
        packRetail: packRetail || round2(unitRetail * unitsPerPack),
        packWholesale: packWholesale || round2(unitWholesale * unitsPerPack),
        rate: unitRate,
        mrp: unitMrp,
        selling_price: unitRetail,
        wholesale_price: unitWholesale,
        custom_price: item.custom_price ?? med.custom_price ?? null,
        discPct,
        gstRate,
        tax,
        lineTotal,
      });
    }

    const extraDisc = Number(b.discount_amount || 0);
    const totalAmount = Math.max(0, Number((subtotal - extraDisc + totalTax).toFixed(2)));
    const paidAmount = Number(b.paid_amount || 0);
    const balanceAmount = Number((totalAmount - paidAmount).toFixed(2));

    const pInfo = await tx.run(`
      INSERT INTO purchases (purchase_invoice_no, supplier_invoice_ref, supplier_id, branch_id, purchase_date, status, subtotal, discount_amount, tax_amount, total_amount, paid_amount, balance_amount, notes, created_by, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      invoiceNo,
      b.supplier_invoice_ref || null,
      supplier.id,
      req.user.branch_id || 1,
      purchaseDate,
      requestedStatus,
      Number(subtotal.toFixed(2)),
      extraDisc,
      Number(totalTax.toFixed(2)),
      totalAmount,
      paidAmount,
      balanceAmount,
      b.notes || null,
      req.user.id,
      requestedStatus === 'received' ? req.user.id : null
    );
    const purchaseId = Number(pInfo.lastInsertRowid);

    for (const it of computedItems) {
      await tx.run(`
        INSERT INTO purchase_items (purchase_id, medicine_id, batch_number, mfg_date, expiry_date, quantity, free_quantity, pack_quantity, units_per_pack, pack_rate, pack_mrp, pack_retail_price, pack_wholesale_price, purchase_rate, mrp, selling_price, wholesale_price, custom_price, discount_percent, gst_rate, tax_amount, line_total)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        purchaseId,
        Number(it.medicine_id),
        it.batch_number.trim(),
        it.mfg_date || null,
        it.expiry_date,
        it.qty,
        it.freeQty,
        it.packQty,
        it.unitsPerPack,
        it.packRate,
        it.packMrp,
        it.packRetail,
        it.packWholesale,
        it.rate,
        it.mrp,
        it.selling_price,
        it.wholesale_price,
        it.custom_price,
        it.discPct,
        it.gstRate,
        Number(it.tax.toFixed(2)),
        Number(it.lineTotal.toFixed(2))
      );
    }

    if (requestedStatus === 'received') {
      await applyPurchaseStock(tx, purchaseId, req.user.id);
      await tx.run('UPDATE suppliers SET current_balance = current_balance + ? WHERE id = ?', balanceAmount, supplier.id);
      if (paidAmount > 0) {
        const payNo = await nextDocNumber(tx, 'pay_prefix', 'PAY-2026-', 'payments', 'receipt_no');
        await tx.run(`
          INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, payment_date, notes, created_by)
          VALUES (?, 'supplier', ?, 'purchase', ?, 'out', ?, ?, ?, ?, ?)
        `, payNo, supplier.id, purchaseId, b.payment_mode || 'bank', paidAmount, purchaseDate, `Payment on ${invoiceNo}`, req.user.id);
      }
    } else {
      await createNotification(tx, {
        category: 'purchase',
        title: 'Purchase Approval Needed',
        message: `Purchase ${invoiceNo} from ${supplier.name} (₹${totalAmount}) submitted for approval.`,
      });
    }

    await logAudit(tx, { user: req.user, module: 'purchases', action: 'create', entityType: 'purchase', entityId: purchaseId, details: `${invoiceNo} (${requestedStatus})` });
    return await tx.get('SELECT * FROM purchases WHERE id = ?', purchaseId);
  });

  res.status(201).json({ purchase: created });
}));

router.post('/:id/approve', requireAuth, requirePermission('purchase_approval', 'approve'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const updated = await withTransaction(db, async (tx) => {
    const p = await tx.get('SELECT * FROM purchases WHERE id = ?', id);
    if (!p) throw Object.assign(new Error('Purchase not found'), { status: 404 });
    if (p.status === 'received') throw Object.assign(new Error('Purchase already received'), { status: 400 });

    await tx.run("UPDATE purchases SET status = 'received', approved_by = ? WHERE id = ?", req.user.id, id);
    await applyPurchaseStock(tx, id, req.user.id);
    await tx.run('UPDATE suppliers SET current_balance = current_balance + ? WHERE id = ?', p.balance_amount, p.supplier_id);
    if (p.paid_amount > 0) {
      const payNo = await nextDocNumber(tx, 'pay_prefix', 'PAY-2026-', 'payments', 'receipt_no');
      await tx.run(`
        INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, payment_date, notes, created_by)
        VALUES (?, 'supplier', ?, 'purchase', ?, 'out', 'bank', ?, ?, ?, ?)
      `, payNo, p.supplier_id, id, p.paid_amount, p.purchase_date, `Approved payment for ${p.purchase_invoice_no}`, req.user.id);
    }
    await logAudit(tx, { user: req.user, module: 'purchases', action: 'approve', entityType: 'purchase', entityId: id, details: `Approved ${p.purchase_invoice_no}` });
    return await tx.get('SELECT * FROM purchases WHERE id = ?', id);
  });
  res.json({ purchase: updated });
}));

router.post('/:id/upload-invoice', requireAuth, requirePermission('purchases', 'add'), upload.single('invoice'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'File required' });
  const db = getDb();
  const url = `/uploads/${req.file.filename}`;
  await db.run('UPDATE purchases SET invoice_file_url = ? WHERE id = ?', url, Number(req.params.id));
  res.json({ invoice_file_url: url });
}));

// --- PURCHASE RETURNS ---
router.get('/returns/list', requireAuth, requirePermission('purchase_returns', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT pr.*, s.name as supplier_name, p.purchase_invoice_no, u.full_name as created_by_name
    FROM purchase_returns pr
    JOIN suppliers s ON s.id = pr.supplier_id
    JOIN purchases p ON p.id = pr.purchase_id
    LEFT JOIN users u ON u.id = pr.created_by
    ORDER BY pr.id DESC
  `);
  res.json({ returns: rows });
}));

router.post('/returns', requireAuth, requirePermission('purchase_returns', 'add'), asyncHandler(async (req, res) => {
  const { purchase_id, items, reason } = req.body || {};
  if (!purchase_id || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'purchase_id and return items are required' });
  }
  const db = getDb();
  const canApprove = req.user.role_name === 'Admin' || req.user.role_name === 'Super Admin' || Boolean(req.user.permissions?.purchase_returns?.approve);

  const created = await withTransaction(db, async (tx) => {
    const purchase = await tx.get('SELECT * FROM purchases WHERE id = ?', Number(purchase_id));
    if (!purchase) throw Object.assign(new Error('Purchase invoice not found'), { status: 404 });

    let total = 0;
    for (const it of items) {
      const batch = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', Number(it.batch_id));
      const qty = Number(it.quantity || 0);
      if (!batch || qty <= 0 || batch.quantity < qty) {
        throw Object.assign(new Error('Invalid batch or return quantity exceeds current batch stock'), { status: 400 });
      }
      total += qty * Number(it.unit_rate || batch.purchase_rate);
    }

    const retNo = await nextDocNumber(tx, 'pret_prefix', 'PRET-2026-', 'purchase_returns', 'return_no');
    const status = canApprove ? 'approved' : 'pending';
    const rInfo = await tx.run(`
      INSERT INTO purchase_returns (return_no, purchase_id, supplier_id, return_date, reason, total_amount, credit_adjustment, status, created_by, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, retNo, purchase.id, purchase.supplier_id, new Date().toISOString().slice(0, 10), reason || null, Number(total.toFixed(2)), canApprove ? Number(total.toFixed(2)) : 0, status, req.user.id, canApprove ? req.user.id : null);
    const retId = Number(rInfo.lastInsertRowid);

    for (const it of items) {
      const batch = await tx.get('SELECT * FROM medicine_batches WHERE id = ?', Number(it.batch_id));
      const qty = Number(it.quantity);
      const rate = Number(it.unit_rate || batch.purchase_rate);
      await tx.run('INSERT INTO purchase_return_items (purchase_return_id, medicine_id, batch_id, quantity, unit_rate, line_total) VALUES (?, ?, ?, ?, ?, ?)',
        retId, batch.medicine_id, batch.id, qty, rate, Number((qty * rate).toFixed(2))
      );
      if (canApprove) {
        await tx.run('UPDATE medicine_batches SET quantity = quantity - ? WHERE id = ?', qty, batch.id);
        await tx.run(`
          INSERT INTO stock_transactions (medicine_id, batch_id, branch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
          VALUES (?, ?, ?, 'purchase_return_out', ?, ?, 'purchase_return', ?, ?, ?)
        `, batch.medicine_id, batch.id, batch.branch_id, -qty, batch.quantity - qty, retId, `Returned to supplier (${retNo})`, req.user.id);
      }
    }

    if (canApprove) {
      await tx.run('UPDATE suppliers SET current_balance = MAX(0, current_balance - ?) WHERE id = ?', Number(total.toFixed(2)), purchase.supplier_id);
    }

    await logAudit(tx, { user: req.user, module: 'purchase_returns', action: 'create', entityType: 'purchase_return', entityId: retId, details: retNo });
    return await tx.get('SELECT * FROM purchase_returns WHERE id = ?', retId);
  });

  res.status(201).json({ purchaseReturn: created });
}));

export default router;
