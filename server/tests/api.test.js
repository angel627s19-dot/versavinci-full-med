import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tmpDb = path.join(os.tmpdir(), `medcare-test-${Date.now()}.sqlite`);
process.env.DB_PATH = tmpDb;

const { createApp } = await import('../src/index.js');
const { getDb, resetDbInstance } = await import('../src/db/index.js');

const app = await createApp();
const server = app.listen(0);
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

async function req(urlPath, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.after(() => {
  server.close();
  resetDbInstance(null);
  if (fs.existsSync(tmpDb)) {
    try { fs.unlinkSync(tmpDb); } catch { /* ignore */ }
  }
});

test('RBAC, POS batch rules, stock reconciliation, returns, and backup', async () => {
  // 1. Login as Cashier and Admin
  const cashierLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { username: 'cashier', password: 'password123' },
  });
  assert.equal(cashierLogin.status, 200);
  const cashierToken = cashierLogin.data.token;

  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'password123' },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  // 2. RBAC: Cashier is blocked from financial reports, settings, and salary
  const cashierReports = await req('/api/reports/summary', { token: cashierToken });
  assert.equal(cashierReports.status, 403);

  const cashierSettings = await req('/api/system/settings', { method: 'PUT', token: cashierToken, body: { store_name: 'Hacked' } });
  assert.equal(cashierSettings.status, 403);

  // 3. POS rule: Expired batch must be blocked
  const db = getDb();
  const expiredBatch = await db.get("SELECT id FROM medicine_batches WHERE batch_number = 'DL23-OLD'");
  const expiredSale = await req('/api/sales', {
    method: 'POST',
    token: cashierToken,
    body: { items: [{ batch_id: expiredBatch.id, quantity: 1 }] },
  });
  assert.equal(expiredSale.status, 400);
  assert.match(expiredSale.data.error, /expired/i);

  // 4. POS rule: Over-selling available batch stock must be blocked
  const activeBatch = await db.get("SELECT id, quantity FROM medicine_batches WHERE batch_number = 'DL24-A1'");
  const overSale = await req('/api/sales', {
    method: 'POST',
    token: cashierToken,
    body: { items: [{ batch_id: activeBatch.id, quantity: activeBatch.quantity + 5 }] },
  });
  assert.equal(overSale.status, 400);
  assert.match(overSale.data.error, /insufficient stock/i);

  // 5. Valid POS sale with split payment (Normal Customer: 18% disc + 5% tax on 5 pcs @ Rs 3.00 = Rs 15 -> -18% = 12.30 -> +5% = 12.92)
  const validSale = await req('/api/sales', {
    method: 'POST',
    token: cashierToken,
    body: {
      customer_id: 1,
      sale_type: 'retail',
      customer_tier: 'normal',
      items: [{ batch_id: activeBatch.id, quantity: 5 }],
      split_payments: [
        { payment_mode: 'cash', amount: 10 },
        { payment_mode: 'upi', amount: 2.92 },
      ],
    },
  });
  assert.equal(validSale.status, 201);
  assert.equal(validSale.data.sale.grand_total, 12.92);
  assert.equal(validSale.data.sale.payment_mode, 'split');

  const afterSaleBatch = await db.get("SELECT quantity FROM medicine_batches WHERE id = ?", activeBatch.id);
  assert.equal(afterSaleBatch.quantity, activeBatch.quantity - 5);

  // 6. Cashier cannot void invoice; Admin can void invoice and stock restores
  const cashierVoid = await req(`/api/sales/${validSale.data.sale.id}/void`, {
    method: 'POST',
    token: cashierToken,
    body: { reason: 'Test' },
  });
  assert.equal(cashierVoid.status, 403);

  const adminVoid = await req(`/api/sales/${validSale.data.sale.id}/void`, {
    method: 'POST',
    token: adminToken,
    body: { reason: 'Customer cancelled' },
  });
  assert.equal(adminVoid.status, 200);
  assert.equal(adminVoid.data.sale.status, 'voided');

  const restoredBatch = await db.get("SELECT quantity FROM medicine_batches WHERE id = ?", activeBatch.id);
  assert.equal(restoredBatch.quantity, activeBatch.quantity);

  // 7. Strip-level Medicine Creation (15 meds/strip) auto-divides MRP, Retail, Wholesale, Cost
  const med15Res = await req('/api/catalog/medicines', {
    method: 'POST',
    token: adminToken,
    body: {
      medicine_code: 'MED-15STRIP',
      name: 'Strip15 Test Med',
      units_per_pack: 15,
      pack_purchase_price: 150,
      pack_mrp: 300,
      pack_retail_price: 240,
      pack_wholesale_price: 195,
    },
  });
  assert.equal(med15Res.status, 201);
  assert.equal(med15Res.data.medicine.purchase_price, 10);
  assert.equal(med15Res.data.medicine.mrp, 20);
  assert.equal(med15Res.data.medicine.selling_price, 16);
  assert.equal(med15Res.data.medicine.wholesale_price, 13);

  // 7b. Unified Pack Purchase: buy 1 strip of 10 tablets at Strip Cost Rs 100, Strip MRP 150, Strip Retail 120, Strip Wholesale 100
  const futureDate = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const purchaseRes = await req('/api/purchases', {
    method: 'POST',
    token: adminToken,
    body: {
      supplier_id: 1,
      paid_amount: 105,
      items: [
        {
          medicine_id: 1,
          batch_number: 'DL26-STRIP',
          expiry_date: futureDate,
          pack_quantity: 1,
          units_per_pack: 10,
          pack_rate: 100,
          pack_mrp: 150,
          pack_retail_price: 120,
          pack_wholesale_price: 100,
          gst_rate: 5,
        },
      ],
    },
  });
  assert.equal(purchaseRes.status, 201);
  const stripBatch = await db.get("SELECT id, quantity, purchase_rate, mrp, selling_price, wholesale_price FROM medicine_batches WHERE batch_number = 'DL26-STRIP'");
  assert.equal(stripBatch.quantity, 10);
  assert.equal(stripBatch.purchase_rate, 10);
  assert.equal(stripBatch.mrp, 15);
  assert.equal(stripBatch.selling_price, 12);
  assert.equal(stripBatch.wholesale_price, 10);

  // 8. Non-owner cannot override custom POS unit price
  const cashierCustomHack = await req('/api/sales', {
    method: 'POST',
    token: cashierToken,
    body: {
      sale_type: 'custom',
      customer_tier: 'normal',
      items: [{ batch_id: stripBatch.id, quantity: 2, price_mode: 'custom', unit_price: 1 }],
    },
  });
  assert.equal(cashierCustomHack.status, 403);

  // 9. Little Special (20% disc + 5% tax) & More Special (20.5% disc + 5% tax) on Wholesale price (Rs 10/pc)
  // 5 pcs * Rs 10 = 50 -> -20% = 40 -> +5% = 42.00
  const littleSpecialSale = await req('/api/sales', {
    method: 'POST',
    token: cashierToken,
    body: {
      sale_type: 'wholesale',
      customer_tier: 'little_special',
      items: [{ batch_id: stripBatch.id, quantity: 5 }],
    },
  });
  assert.equal(littleSpecialSale.status, 201);
  assert.equal(littleSpecialSale.data.sale.grand_total, 42);
  assert.equal(littleSpecialSale.data.sale.sale_type, 'wholesale');

  // Remaining 5 pcs from same unified batch -> More Special: 5 * 10 = 50 -> -20.5% (10.25) = 39.75 -> +5% (1.99) = 41.74
  const moreSpecialSale = await req('/api/sales', {
    method: 'POST',
    token: adminToken,
    body: {
      sale_type: 'wholesale',
      customer_tier: 'more_special',
      items: [{ batch_id: stripBatch.id, quantity: 5 }],
    },
  });
  assert.equal(moreSpecialSale.status, 201);
  assert.equal(moreSpecialSale.data.sale.grand_total, 41.74);

  const emptyStripBatch = await db.get("SELECT quantity FROM medicine_batches WHERE id = ?", stripBatch.id);
  assert.equal(emptyStripBatch.quantity, 0);

  // 10. Reports & Backup creation work for Admin
  const reports = await req('/api/reports/summary', { token: adminToken });
  assert.equal(reports.status, 200);
  assert.ok(typeof reports.data.profitLoss.netProfit === 'number');

  const backup = await req('/api/system/backups/create', { method: 'POST', token: adminToken });
  assert.equal(backup.status, 201);
  assert.match(backup.data.filename, /^backup-.*\.json$/);
});
