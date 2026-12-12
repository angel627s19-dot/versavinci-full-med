import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/audit.js';

const router = Router();

router.get('/', requireAuth, requirePermission('dashboard', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);
  const isAdmin = req.user.panel_type === 'admin' || req.user.panel_type === 'super_admin' || Boolean(req.user.permissions?.reports?.view);

  const counts = {
    medicines: (await db.get('SELECT COUNT(*) as c FROM medicines WHERE is_active = 1')).c,
    categories: (await db.get('SELECT COUNT(*) as c FROM categories WHERE is_active = 1')).c,
    suppliers: (await db.get('SELECT COUNT(*) as c FROM suppliers WHERE is_active = 1')).c,
    customers: (await db.get('SELECT COUNT(*) as c FROM customers WHERE is_active = 1')).c,
    employees: (await db.get("SELECT COUNT(*) as c FROM employees WHERE status = 'active'")).c,
  };

  const todaySales = await db.get(`
    SELECT COUNT(*) as bills, COALESCE(SUM(grand_total), 0) as total, COALESCE(SUM(paid_amount), 0) as collected
    FROM sales WHERE status = 'completed' AND substr(sale_date, 1, 10) = ?
  `, today);

  const monthSales = await db.get(`
    SELECT COUNT(*) as bills, COALESCE(SUM(grand_total), 0) as total
    FROM sales WHERE status = 'completed' AND substr(sale_date, 1, 7) = ?
  `, monthPrefix);

  const todayPurchases = await db.get(`
    SELECT COUNT(*) as count, COALESCE(SUM(total_amount), 0) as total
    FROM purchases WHERE status != 'cancelled' AND substr(purchase_date, 1, 10) = ?
  `, today);

  const monthPurchases = await db.get(`
    SELECT COUNT(*) as count, COALESCE(SUM(total_amount), 0) as total
    FROM purchases WHERE status != 'cancelled' AND substr(purchase_date, 1, 7) = ?
  `, monthPrefix);

  const monthExpenses = (await db.get(`
    SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE substr(expense_date, 1, 7) = ?
  `, monthPrefix)).total;

  const cogsRow = await db.get(`
    SELECT COALESCE(SUM(si.quantity * si.purchase_rate), 0) as cogs
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE s.status = 'completed' AND substr(s.sale_date, 1, 7) = ?
  `, monthPrefix);

  const customerDues = (await db.get('SELECT COALESCE(SUM(current_due), 0) as total FROM customers WHERE current_due > 0')).total;
  const supplierDues = (await db.get('SELECT COALESCE(SUM(current_balance), 0) as total FROM suppliers WHERE current_balance > 0')).total;

  const lowStockCount = (await db.get(`
    SELECT COUNT(*) as c FROM (
      SELECT m.id, m.min_stock, COALESCE(SUM(CASE WHEN b.expiry_date >= ? AND b.is_blocked = 0 THEN b.quantity ELSE 0 END), 0) as avail
      FROM medicines m
      LEFT JOIN medicine_batches b ON b.medicine_id = m.id
      WHERE m.is_active = 1
      GROUP BY m.id
      HAVING avail > 0 AND avail <= m.min_stock
    )
  `, today)).c;

  const outOfStockCount = (await db.get(`
    SELECT COUNT(*) as c FROM (
      SELECT m.id, COALESCE(SUM(CASE WHEN b.expiry_date >= ? AND b.is_blocked = 0 THEN b.quantity ELSE 0 END), 0) as avail
      FROM medicines m
      LEFT JOIN medicine_batches b ON b.medicine_id = m.id
      WHERE m.is_active = 1
      GROUP BY m.id
      HAVING avail = 0
    )
  `, today)).c;

  const expiredCount = (await db.get('SELECT COUNT(*) as c FROM medicine_batches WHERE expiry_date < ? AND quantity > 0', today)).c;

  const d90 = new Date();
  d90.setDate(d90.getDate() + 90);
  const d90Str = d90.toISOString().slice(0, 10);
  const nearExpiryCount = (await db.get('SELECT COUNT(*) as c FROM medicine_batches WHERE expiry_date >= ? AND expiry_date <= ? AND quantity > 0', today, d90Str)).c;

  const recentSales = await db.all(`
    SELECT s.id, s.invoice_no, s.customer_name, s.sale_date, s.grand_total, s.paid_amount, s.due_amount, s.payment_mode, s.payment_status, u.full_name as cashier_name
    FROM sales s LEFT JOIN users u ON u.id = s.created_by
    ORDER BY s.id DESC LIMIT 6
  `);

  const recentPurchases = await db.all(`
    SELECT p.id, p.purchase_invoice_no, p.purchase_date, p.total_amount, p.balance_amount, p.status, sup.name as supplier_name
    FROM purchases p JOIN suppliers sup ON sup.id = p.supplier_id
    ORDER BY p.id DESC LIMIT 6
  `);

  const dailySeries = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const ds = d.toISOString().slice(0, 10);
    const sAmt = (await db.get("SELECT COALESCE(SUM(grand_total), 0) as t FROM sales WHERE status = 'completed' AND substr(sale_date, 1, 10) = ?", ds)).t;
    const pAmt = (await db.get("SELECT COALESCE(SUM(total_amount), 0) as t FROM purchases WHERE status != 'cancelled' AND substr(purchase_date, 1, 10) = ?", ds)).t;
    const cogsDay = (await db.get("SELECT COALESCE(SUM(si.quantity * si.purchase_rate), 0) as c FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.status = 'completed' AND substr(s.sale_date, 1, 10) = ?", ds)).c;
    dailySeries.push({
      date: ds.slice(5),
      sales: Number(Number(sAmt).toFixed(2)),
      purchases: Number(Number(pAmt).toFixed(2)),
      profit: isAdmin ? Number((Number(sAmt) - Number(cogsDay)).toFixed(2)) : null,
    });
  }

  const paymentMethods = await db.all(`
    SELECT payment_mode, COALESCE(SUM(amount), 0) as total
    FROM payments WHERE payment_direction = 'in' AND is_reversal = 0
    GROUP BY payment_mode
  `);

  const mySalesToday = await db.get(`
    SELECT COUNT(*) as bills, COALESCE(SUM(grand_total), 0) as total, COALESCE(SUM(paid_amount), 0) as collected
    FROM sales WHERE status = 'completed' AND created_by = ? AND substr(sale_date, 1, 10) = ?
  `, req.user.id, today);

  const empRow = await db.get('SELECT id FROM employees WHERE user_id = ?', req.user.id);
  const myAttendanceToday = empRow
    ? await db.get('SELECT status, check_in, check_out FROM attendance WHERE employee_id = ? AND att_date = ?', empRow.id, today)
    : null;

  const unreadNotifications = (await db.get('SELECT COUNT(*) as c FROM notifications WHERE is_read = 0')).c;

  res.json({
    counts,
    sales: {
      today: todaySales,
      month: monthSales,
      myToday: mySalesToday,
    },
    purchases: {
      today: todayPurchases,
      month: monthPurchases,
    },
    financials: isAdmin
      ? {
          monthRevenue: Number(Number(monthSales.total).toFixed(2)),
          monthExpenses: Number(Number(monthExpenses).toFixed(2)),
          estimatedProfit: Number((Number(monthSales.total) - Number(cogsRow.cogs) - Number(monthExpenses)).toFixed(2)),
          customerDues: Number(Number(customerDues).toFixed(2)),
          supplierDues: Number(Number(supplierDues).toFixed(2)),
        }
      : {
          customerDues: Number(Number(customerDues).toFixed(2)),
        },
    alerts: {
      lowStockCount,
      outOfStockCount,
      expiredCount,
      nearExpiryCount,
      unreadNotifications,
    },
    myAttendanceToday,
    recentSales,
    recentPurchases: req.user.permissions?.purchases?.view ? recentPurchases : [],
    charts: {
      dailySeries,
      paymentMethods,
    },
  });
}));

export default router;
