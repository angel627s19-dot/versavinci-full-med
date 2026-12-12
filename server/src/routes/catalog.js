import { Router } from 'express';
import xlsx from 'xlsx';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, logAudit } from '../middleware/audit.js';
import { upload } from '../middleware/upload.js';

const router = Router();

function canSeePurchaseCost(user) {
  return (
    user.role_name === 'Admin' ||
    user.role_name === 'Super Admin' ||
    Boolean(user.permissions?.purchases?.add) ||
    Boolean(user.permissions?.reports?.view)
  );
}

function isOwner(user) {
  return user.panel_type === 'admin' || user.panel_type === 'super_admin';
}

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function resolveStripAndUnitPrices(b, existing = null) {
  const units = Math.max(1, Number(b.units_per_pack ?? existing?.units_per_pack ?? 10));
  const resolvePair = (packKey, unitKey, fallbackUnit = 0) => {
    const hasPack = b[packKey] !== undefined && b[packKey] !== '' && b[packKey] !== null;
    if (hasPack) {
      const packVal = Number(b[packKey]);
      return { pack: packVal, unit: round2(packVal / units) };
    }
    if (b[unitKey] !== undefined && b[unitKey] !== '' && b[unitKey] !== null) {
      const unitVal = Number(b[unitKey]);
      return { pack: round2(unitVal * units), unit: unitVal };
    }
    const prevUnit = existing ? Number(existing[unitKey] ?? fallbackUnit) : fallbackUnit;
    const prevPack = existing && Number(existing[packKey] || 0) > 0 ? Number(existing[packKey]) : round2(prevUnit * units);
    return { pack: prevPack, unit: round2(prevPack / units) };
  };

  return {
    units,
    cost: resolvePair('pack_purchase_price', 'purchase_price', 0),
    retail: resolvePair('pack_retail_price', 'selling_price', 0),
    wholesale: resolvePair('pack_wholesale_price', 'wholesale_price', 0),
    mrp: resolvePair('pack_mrp', 'mrp', 0),
  };
}

// --- MEDICINES ---
router.get('/medicines', requireAuth, requirePermission('medicines', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { q = '', category_id, manufacturer_id, status } = req.query;
  const today = new Date().toISOString().slice(0, 10);
  const showCost = canSeePurchaseCost(req.user);

  let sql = `
    SELECT m.*, c.name as category_name, mf.company_name as manufacturer_name,
      COALESCE((SELECT SUM(quantity) FROM medicine_batches b WHERE b.medicine_id = m.id AND b.expiry_date >= ? AND b.is_blocked = 0), 0) as sellable_stock,
      COALESCE((SELECT SUM(quantity) FROM medicine_batches b WHERE b.medicine_id = m.id), 0) as total_stock
    FROM medicines m
    LEFT JOIN categories c ON c.id = m.category_id
    LEFT JOIN manufacturers mf ON mf.id = m.manufacturer_id
    WHERE 1=1
  `;
  const params = [today];

  if (q) {
    sql += ' AND (m.name LIKE ? OR m.generic_name LIKE ? OR m.medicine_code LIKE ? OR m.barcode LIKE ? OR m.composition LIKE ?)';
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  if (category_id) {
    sql += ' AND m.category_id = ?';
    params.push(Number(category_id));
  }
  if (manufacturer_id) {
    sql += ' AND m.manufacturer_id = ?';
    params.push(Number(manufacturer_id));
  }
  if (status === 'active') sql += ' AND m.is_active = 1';
  if (status === 'inactive') sql += ' AND m.is_active = 0';

  sql += ' ORDER BY m.name ASC';
  const rows = (await db.all(sql, ...params)).map((r) => {
    if (!showCost) {
      const { purchase_price, pack_purchase_price, ...rest } = r;
      return rest;
    }
    return r;
  });
  res.json({ medicines: rows });
}));

router.get('/medicines/export', requireAuth, requirePermission('medicines', 'export'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT m.medicine_code, m.barcode, m.name, m.generic_name, m.brand_name, c.name as category, mf.company_name as manufacturer,
           m.composition, m.dosage_form, m.hsn_code, m.units_per_pack, m.purchase_price, m.selling_price, m.wholesale_price, m.mrp, m.gst_rate, m.min_stock, m.rack_location
    FROM medicines m
    LEFT JOIN categories c ON c.id = m.category_id
    LEFT JOIN manufacturers mf ON mf.id = m.manufacturer_id
    ORDER BY m.name ASC
  `);
  const ws = xlsx.utils.json_to_sheet(rows);
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, ws, 'Medicines');
  const buf = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="medicines_catalogue.xlsx"');
  res.send(buf);
}));

router.post('/medicines/import', requireAuth, requirePermission('medicines', 'add'), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Excel/CSV file is required' });
  const db = getDb();
  const wb = xlsx.readFile(req.file.path);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = xlsx.utils.sheet_to_json(sheet);
  let imported = 0;

  await withTransaction(db, async (tx) => {
    for (const r of rows) {
      if (!r.name || !r.medicine_code) continue;
      const result = await tx.run(`
        INSERT OR IGNORE INTO medicines (medicine_code, barcode, name, generic_name, brand_name, composition, dosage_form, hsn_code, units_per_pack, purchase_price, selling_price, wholesale_price, mrp, gst_rate, min_stock, rack_location)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        String(r.medicine_code),
        r.barcode ? String(r.barcode) : null,
        String(r.name),
        r.generic_name || null,
        r.brand_name || null,
        r.composition || null,
        r.dosage_form || 'Tablet',
        r.hsn_code ? String(r.hsn_code) : '3004',
        Number(r.units_per_pack ?? 10),
        Number(r.purchase_price || 0),
        Number(r.selling_price || 0),
        Number(r.wholesale_price || 0),
        Number(r.mrp || 0),
        Number(r.gst_rate ?? 5),
        Number(r.min_stock ?? 10),
        r.rack_location || null
      );
      if (result.changes > 0) imported += 1;
    }
    await logAudit(tx, { user: req.user, module: 'medicines', action: 'import', details: `Imported ${imported} medicines from Excel` });
  });

  res.json({ imported });
}));

router.get('/medicines/:id', requireAuth, requirePermission('medicines', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const med = await db.get(`
    SELECT m.*, c.name as category_name, mf.company_name as manufacturer_name
    FROM medicines m
    LEFT JOIN categories c ON c.id = m.category_id
    LEFT JOIN manufacturers mf ON mf.id = m.manufacturer_id
    WHERE m.id = ?
  `, Number(req.params.id));
  if (!med) return res.status(404).json({ error: 'Medicine not found' });

  const batches = await db.all('SELECT * FROM medicine_batches WHERE medicine_id = ? ORDER BY expiry_date ASC', med.id);
  const history = await db.all(`
    SELECT st.*, u.full_name as user_name, b.batch_number
    FROM stock_transactions st
    LEFT JOIN users u ON u.id = st.created_by
    LEFT JOIN medicine_batches b ON b.id = st.batch_id
    WHERE st.medicine_id = ?
    ORDER BY st.id DESC LIMIT 30
  `, med.id);

  if (!canSeePurchaseCost(req.user)) {
    delete med.purchase_price;
    delete med.pack_purchase_price;
  }
  res.json({ medicine: med, batches, history });
}));

router.post('/medicines', requireAuth, requirePermission('medicines', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.medicine_code) {
    return res.status(400).json({ error: 'Medicine name and code are required' });
  }
  const db = getDb();
  const exists = await db.get('SELECT id FROM medicines WHERE medicine_code = ? OR (barcode IS NOT NULL AND barcode = ?)', b.medicine_code, b.barcode || null);
  if (exists) return res.status(409).json({ error: 'Medicine code or barcode already exists' });

  if (!isOwner(req.user) && (b.wholesale_price !== undefined || b.pack_wholesale_price !== undefined || b.custom_price !== undefined)) {
    return res.status(403).json({ error: 'Only Owner/Admin can set wholesale or custom per-piece prices' });
  }

  const p = resolveStripAndUnitPrices(b);

  const info = await db.run(`
    INSERT INTO medicines (
      medicine_code, barcode, name, generic_name, brand_name, category_id, manufacturer_id,
      composition, dosage_form, description, hsn_code, units_per_pack,
      pack_purchase_price, pack_retail_price, pack_wholesale_price, pack_mrp,
      purchase_price, selling_price, wholesale_price, custom_price, mrp,
      gst_rate, min_stock, rack_location, is_prescription_required, is_active
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    b.medicine_code.trim(),
    b.barcode?.trim() || null,
    b.name.trim(),
    b.generic_name || null,
    b.brand_name || null,
    b.category_id ? Number(b.category_id) : null,
    b.manufacturer_id ? Number(b.manufacturer_id) : null,
    b.composition || null,
    b.dosage_form || 'Tablet',
    b.description || null,
    b.hsn_code || '3004',
    p.units,
    p.cost.pack,
    p.retail.pack,
    p.wholesale.pack,
    p.mrp.pack,
    p.cost.unit,
    p.retail.unit,
    p.wholesale.unit,
    b.custom_price !== undefined && b.custom_price !== '' && b.custom_price !== null ? Number(b.custom_price) : null,
    p.mrp.unit,
    Number(b.gst_rate ?? 5),
    Number(b.min_stock ?? 10),
    b.rack_location || null,
    b.is_prescription_required ? 1 : 0,
    b.is_active === false ? 0 : 1
  );

  await logAudit(db, { user: req.user, module: 'medicines', action: 'create', entityType: 'medicine', entityId: info.lastInsertRowid, details: `Added medicine ${b.name}` });
  const created = await db.get('SELECT * FROM medicines WHERE id = ?', Number(info.lastInsertRowid));
  res.status(201).json({ medicine: created });
}));

router.put('/medicines/:id', requireAuth, requirePermission('medicines', 'edit'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM medicines WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Medicine not found' });

  const b = req.body || {};
  const owner = isOwner(req.user);
  const p = resolveStripAndUnitPrices(b, existing);
  const nextCustom = b.custom_price !== undefined
    ? (b.custom_price === '' || b.custom_price === null ? null : Number(b.custom_price))
    : existing.custom_price;

  const priceChanged =
    p.wholesale.unit !== Number(existing.wholesale_price) ||
    p.retail.unit !== Number(existing.selling_price) ||
    nextCustom !== existing.custom_price;
  if (!owner && priceChanged) {
    return res.status(403).json({ error: 'Only Owner/Admin can modify retail, wholesale, or custom prices' });
  }

  await db.run(`
    UPDATE medicines SET
      medicine_code = ?, barcode = ?, name = ?, generic_name = ?, brand_name = ?,
      category_id = ?, manufacturer_id = ?, composition = ?, dosage_form = ?, description = ?,
      hsn_code = ?, units_per_pack = ?,
      pack_purchase_price = ?, pack_retail_price = ?, pack_wholesale_price = ?, pack_mrp = ?,
      purchase_price = ?, selling_price = ?, wholesale_price = ?, custom_price = ?, mrp = ?, gst_rate = ?,
      min_stock = ?, rack_location = ?, is_prescription_required = ?, is_active = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `,
    b.medicine_code ?? existing.medicine_code,
    b.barcode !== undefined ? (b.barcode || null) : existing.barcode,
    b.name ?? existing.name,
    b.generic_name ?? existing.generic_name,
    b.brand_name ?? existing.brand_name,
    b.category_id !== undefined ? (b.category_id ? Number(b.category_id) : null) : existing.category_id,
    b.manufacturer_id !== undefined ? (b.manufacturer_id ? Number(b.manufacturer_id) : null) : existing.manufacturer_id,
    b.composition ?? existing.composition,
    b.dosage_form ?? existing.dosage_form,
    b.description ?? existing.description,
    b.hsn_code ?? existing.hsn_code,
    p.units,
    p.cost.pack,
    p.retail.pack,
    p.wholesale.pack,
    p.mrp.pack,
    p.cost.unit,
    p.retail.unit,
    p.wholesale.unit,
    nextCustom,
    p.mrp.unit,
    b.gst_rate !== undefined ? Number(b.gst_rate) : existing.gst_rate,
    b.min_stock !== undefined ? Number(b.min_stock) : existing.min_stock,
    b.rack_location ?? existing.rack_location,
    b.is_prescription_required !== undefined ? (b.is_prescription_required ? 1 : 0) : existing.is_prescription_required,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );

  if (owner && b.sync_batches !== false) {
    await db.run(`
      UPDATE medicine_batches SET
        selling_price = ?, wholesale_price = ?, custom_price = ?, mrp = ?, units_per_pack = ?,
        pack_retail_price = ?, pack_wholesale_price = ?, pack_mrp = ?
      WHERE medicine_id = ?
    `, p.retail.unit, p.wholesale.unit, nextCustom, p.mrp.unit, p.units, p.retail.pack, p.wholesale.pack, p.mrp.pack, id);
  }

  await logAudit(db, { user: req.user, module: 'medicines', action: 'update', entityType: 'medicine', entityId: id, details: `Updated medicine ${b.name || existing.name}` });
  res.json({ medicine: await db.get('SELECT * FROM medicines WHERE id = ?', id) });
}));

router.delete('/medicines/:id', requireAuth, requirePermission('medicines', 'delete'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  await db.run("UPDATE medicines SET is_active = 0, updated_at = datetime('now') WHERE id = ?", id);
  await logAudit(db, { user: req.user, module: 'medicines', action: 'deactivate', entityType: 'medicine', entityId: id, details: 'Deactivated medicine' });
  res.json({ ok: true });
}));

// --- CATEGORIES ---
router.get('/categories', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT c.*, (SELECT COUNT(*) FROM medicines m WHERE m.category_id = c.id) as medicine_count
    FROM categories c ORDER BY c.name ASC
  `);
  res.json({ categories: rows });
}));

router.post('/categories', requireAuth, requirePermission('categories', 'add'), asyncHandler(async (req, res) => {
  const { name, description, image_url } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Category name is required' });
  const db = getDb();
  const info = await db.run('INSERT INTO categories (name, description, image_url) VALUES (?, ?, ?)', name.trim(), description || null, image_url || null);
  await logAudit(db, { user: req.user, module: 'categories', action: 'create', entityType: 'category', entityId: info.lastInsertRowid, details: name });
  res.status(201).json({ category: await db.get('SELECT * FROM categories WHERE id = ?', Number(info.lastInsertRowid)) });
}));

router.put('/categories/:id', requireAuth, requirePermission('categories', 'edit'), asyncHandler(async (req, res) => {
  const { name, description, is_active } = req.body || {};
  const db = getDb();
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM categories WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Category not found' });
  await db.run('UPDATE categories SET name = ?, description = ?, is_active = ? WHERE id = ?',
    name ?? existing.name,
    description ?? existing.description,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    id
  );
  res.json({ category: await db.get('SELECT * FROM categories WHERE id = ?', id) });
}));

// --- MANUFACTURERS ---
router.get('/manufacturers', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT mf.*, (SELECT COUNT(*) FROM medicines m WHERE m.manufacturer_id = mf.id) as medicine_count
    FROM manufacturers mf ORDER BY mf.company_name ASC
  `);
  res.json({ manufacturers: rows });
}));

router.post('/manufacturers', requireAuth, requirePermission('manufacturers', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.company_name) return res.status(400).json({ error: 'Company name is required' });
  const db = getDb();
  const info = await db.run('INSERT INTO manufacturers (company_name, contact_person, mobile, email, address, gst_number) VALUES (?, ?, ?, ?, ?, ?)',
    b.company_name.trim(), b.contact_person || null, b.mobile || null, b.email || null, b.address || null, b.gst_number || null
  );
  res.status(201).json({ manufacturer: await db.get('SELECT * FROM manufacturers WHERE id = ?', Number(info.lastInsertRowid)) });
}));

router.put('/manufacturers/:id', requireAuth, requirePermission('manufacturers', 'edit'), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM manufacturers WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Manufacturer not found' });
  const b = req.body || {};
  await db.run('UPDATE manufacturers SET company_name = ?, contact_person = ?, mobile = ?, email = ?, address = ?, gst_number = ?, is_active = ? WHERE id = ?',
    b.company_name ?? existing.company_name,
    b.contact_person ?? existing.contact_person,
    b.mobile ?? existing.mobile,
    b.email ?? existing.email,
    b.address ?? existing.address,
    b.gst_number ?? existing.gst_number,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    id
  );
  res.json({ manufacturer: await db.get('SELECT * FROM manufacturers WHERE id = ?', id) });
}));

export default router;
