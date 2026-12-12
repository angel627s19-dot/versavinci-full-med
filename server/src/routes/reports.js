import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/audit.js';

const router = Router();

router.get('/summary', requireAuth, requirePermission('reports', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { from = '2000-01-01', to = '2099-12-31' } = req.query;
  const today = new Date().toISOString().slice(0, 10);

  const salesSummary = await db.get(`
    SELECT COUNT(*) as invoice_count,
           COALESCE(SUM(subtotal), 0) as subtotal,
           COALESCE(SUM(discount_amount), 0) as discount_total,
           COALESCE(SUM(tax_amount), 0) as tax_total,
           COALESCE(SUM(grand_total), 0) as grand_total,
           COALESCE(SUM(paid_amount), 0) as paid_total,
           COALESCE(SUM(due_amount), 0) as due_total
    FROM sales
    WHERE status = 'completed' AND substr(sale_date, 1, 10) BETWEEN ? AND ?
  `, from, to);

  const cogs = (await db.get(`
    SELECT COALESCE(SUM(si.quantity * si.purchase_rate), 0) as total_cogs
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE s.status = 'completed' AND substr(s.sale_date, 1, 10) BETWEEN ? AND ?
  `, from, to)).total_cogs;

  const purchaseSummary = await db.get(`
    SELECT COUNT(*) as purchase_count,
           COALESCE(SUM(total_amount), 0) as total_amount,
           COALESCE(SUM(paid_amount), 0) as paid_amount,
           COALESCE(SUM(balance_amount), 0) as balance_amount
    FROM purchases
    WHERE status != 'cancelled' AND purchase_date BETWEEN ? AND ?
  `, from, to);

  const expensesTotal = (await db.get(`
    SELECT COALESCE(SUM(amount), 0) as total
    FROM expenses WHERE expense_date BETWEEN ? AND ?
  `, from, to)).total;

  const grossProfit = Number((Number(salesSummary.grand_total) - Number(salesSummary.tax_total) - Number(cogs)).toFixed(2));
  const netProfit = Number((grossProfit - Number(expensesTotal)).toFixed(2));

  const fastMoving = await db.all(`
    SELECT m.id, m.medicine_code, m.name, COALESCE(SUM(si.quantity), 0) as sold_qty, COALESCE(SUM(si.line_total), 0) as revenue
    FROM medicines m
    LEFT JOIN sale_items si ON si.medicine_id = m.id
    LEFT JOIN sales s ON s.id = si.sale_id AND s.status = 'completed' AND substr(s.sale_date, 1, 10) BETWEEN ? AND ?
    GROUP BY m.id
    ORDER BY sold_qty DESC
  `, from, to);

  const employeeSales = await db.all(`
    SELECT u.id, u.full_name, r.name as role_name,
           COUNT(s.id) as bill_count,
           COALESCE(SUM(s.grand_total), 0) as total_sales
    FROM users u
    JOIN roles r ON r.id = u.role_id
    LEFT JOIN sales s ON s.created_by = u.id AND s.status = 'completed' AND substr(s.sale_date, 1, 10) BETWEEN ? AND ?
    GROUP BY u.id
    ORDER BY total_sales DESC
  `, from, to);

  const categorySales = await db.all(`
    SELECT COALESCE(c.name, 'Uncategorized') as category_name,
           COALESCE(SUM(si.quantity), 0) as qty_sold,
           COALESCE(SUM(si.line_total), 0) as revenue
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    JOIN medicines m ON m.id = si.medicine_id
    LEFT JOIN categories c ON c.id = m.category_id
    WHERE s.status = 'completed' AND substr(s.sale_date, 1, 10) BETWEEN ? AND ?
    GROUP BY c.id
    ORDER BY revenue DESC
  `, from, to);

  const paymentModes = await db.all(`
    SELECT payment_mode, payment_direction, COUNT(*) as txn_count, COALESCE(SUM(amount), 0) as total
    FROM payments
    WHERE payment_date BETWEEN ? AND ? AND is_reversal = 0
    GROUP BY payment_mode, payment_direction
  `, from, to);

  const customerDues = await db.all('SELECT id, name, mobile, current_due FROM customers WHERE current_due > 0 ORDER BY current_due DESC');
  const supplierDues = await db.all('SELECT id, name, mobile, current_balance FROM suppliers WHERE current_balance > 0 ORDER BY current_balance DESC');

  const stockValuation = await db.all(`
    SELECT m.id, m.medicine_code, m.name, b.batch_number, b.expiry_date, b.quantity, b.damaged_quantity,
           b.purchase_rate, b.selling_price, (b.quantity * b.purchase_rate) as cost_value, (b.quantity * b.selling_price) as sale_value,
           CASE WHEN b.expiry_date < ? THEN 'Expired' ELSE 'Valid' END as expiry_status
    FROM medicine_batches b
    JOIN medicines m ON m.id = b.medicine_id
    ORDER BY b.expiry_date ASC
  `, today);

  res.json({
    range: { from, to },
    profitLoss: {
      revenue: Number(Number(salesSummary.grand_total).toFixed(2)),
      taxCollected: Number(Number(salesSummary.tax_total).toFixed(2)),
      cogs: Number(Number(cogs).toFixed(2)),
      grossProfit,
      expenses: Number(Number(expensesTotal).toFixed(2)),
      netProfit,
    },
    salesSummary,
    purchaseSummary,
    fastMoving: fastMoving.filter((r) => r.sold_qty > 0),
    deadStock: fastMoving.filter((r) => r.sold_qty === 0),
    employeeSales,
    categorySales,
    paymentModes,
    customerDues,
    supplierDues,
    stockValuation,
  });
}));

export default router;
