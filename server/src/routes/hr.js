import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb, withTransaction } from '../db/index.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { asyncHandler, createNotification, logAudit } from '../middleware/audit.js';

const router = Router();

// --- EMPLOYEES & ROLES & PERMISSIONS ---
router.get('/roles', requireAuth, requirePermission('employees', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const roles = await db.all('SELECT * FROM roles ORDER BY id ASC');
  const permissions = await db.all('SELECT * FROM permissions ORDER BY module_key, id');
  const rolePermissions = await db.all('SELECT role_id, permission_id, allowed FROM role_permissions');
  res.json({ roles, permissions, rolePermissions });
}));

router.put('/roles/:id/permissions', requireAuth, requirePermission('settings', 'edit'), asyncHandler(async (req, res) => {
  const roleId = Number(req.params.id);
  const { permissionIds = [] } = req.body || {};
  const db = getDb();
  await withTransaction(db, async (tx) => {
    await tx.run('DELETE FROM role_permissions WHERE role_id = ?', roleId);
    for (const pid of permissionIds) {
      await tx.run('INSERT INTO role_permissions (role_id, permission_id, allowed) VALUES (?, ?, 1)', roleId, Number(pid));
    }
    await logAudit(tx, { user: req.user, module: 'permissions', action: 'update_role_permissions', entityType: 'role', entityId: roleId, details: `Updated ${permissionIds.length} permissions` });
  });
  res.json({ ok: true });
}));

router.get('/employees', requireAuth, requirePermission('employees', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = await db.all(`
    SELECT e.*, u.username, u.email, u.full_name, u.phone, u.role_id, u.is_active, u.last_login_at,
           r.name as role_name, r.panel_type,
           (SELECT COALESCE(SUM(s.grand_total), 0) FROM sales s WHERE s.created_by = u.id AND s.status = 'completed') as total_sales
    FROM employees e
    JOIN users u ON u.id = e.user_id
    JOIN roles r ON r.id = u.role_id
    ORDER BY e.id ASC
  `);
  res.json({ employees: rows });
}));

router.post('/employees', requireAuth, requirePermission('employees', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.username || !b.full_name || !b.role_id || !b.password) {
    return res.status(400).json({ error: 'username, full_name, role_id, and password are required' });
  }
  const db = getDb();
  const created = await withTransaction(db, async (tx) => {
    const hash = bcrypt.hashSync(b.password, 10);
    const uInfo = await tx.run(`
      INSERT INTO users (username, email, password_hash, full_name, phone, role_id, branch_id, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `, b.username.trim(), b.email || null, hash, b.full_name.trim(), b.phone || null, Number(b.role_id), Number(b.branch_id || 1));
    const userId = Number(uInfo.lastInsertRowid);
    const empCode = b.employee_code || `EMP-${String(userId).padStart(3, '0')}`;
    const eInfo = await tx.run(`
      INSERT INTO employees (user_id, employee_code, designation, joining_date, basic_salary, allowances, address, emergency_contact, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `, userId, empCode, b.designation || 'Staff', b.joining_date || new Date().toISOString().slice(0, 10), Number(b.basic_salary || 0), Number(b.allowances || 0), b.address || null, b.emergency_contact || null);
    await logAudit(tx, { user: req.user, module: 'employees', action: 'create', entityType: 'employee', entityId: eInfo.lastInsertRowid, details: `Added ${b.full_name}` });
    return await tx.get('SELECT * FROM employees WHERE id = ?', Number(eInfo.lastInsertRowid));
  });
  res.status(201).json({ employee: created });
}));

router.put('/employees/:id', requireAuth, requirePermission('employees', 'edit'), asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body || {};
  const db = getDb();
  const emp = await db.get('SELECT * FROM employees WHERE id = ?', id);
  if (!emp) return res.status(404).json({ error: 'Employee not found' });

  await withTransaction(db, async (tx) => {
    await tx.run(`
      UPDATE employees SET designation = COALESCE(?, designation), basic_salary = COALESCE(?, basic_salary), allowances = COALESCE(?, allowances), status = COALESCE(?, status)
      WHERE id = ?
    `, b.designation || null, b.basic_salary !== undefined ? Number(b.basic_salary) : null, b.allowances !== undefined ? Number(b.allowances) : null, b.status || null, id);

    await tx.run(`
      UPDATE users SET full_name = COALESCE(?, full_name), phone = COALESCE(?, phone), email = COALESCE(?, email),
                       role_id = COALESCE(?, role_id), is_active = COALESCE(?, is_active), updated_at = datetime('now')
      WHERE id = ?
    `, b.full_name || null, b.phone || null, b.email || null, b.role_id ? Number(b.role_id) : null, b.is_active !== undefined ? (b.is_active ? 1 : 0) : null, emp.user_id);

    if (b.new_password) {
      const hash = bcrypt.hashSync(b.new_password, 10);
      await tx.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, emp.user_id);
    }
    await logAudit(tx, { user: req.user, module: 'employees', action: 'update', entityType: 'employee', entityId: id, details: 'Updated employee record' });
  });
  res.json({ ok: true });
}));

// --- ATTENDANCE ---
router.get('/attendance', requireAuth, requirePermission('attendance', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { month = new Date().toISOString().slice(0, 7), mine } = req.query;
  let sql = `
    SELECT a.*, e.employee_code, e.designation, u.full_name
    FROM attendance a
    JOIN employees e ON e.id = a.employee_id
    JOIN users u ON u.id = e.user_id
    WHERE substr(a.att_date, 1, 7) = ?
  `;
  const params = [month];
  if (mine === '1' || (req.user.panel_type === 'employee' && !req.user.permissions?.attendance?.approve)) {
    const myEmp = await db.get('SELECT id FROM employees WHERE user_id = ?', req.user.id);
    if (myEmp) {
      sql += ' AND a.employee_id = ?';
      params.push(myEmp.id);
    }
  }
  sql += ' ORDER BY a.att_date DESC, a.id DESC';
  res.json({ attendance: await db.all(sql, ...params) });
}));

router.post('/attendance/mark', requireAuth, requirePermission('attendance', 'add'), asyncHandler(async (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const today = b.att_date || new Date().toISOString().slice(0, 10);
  const myEmp = await db.get('SELECT id FROM employees WHERE user_id = ?', req.user.id);
  const employeeId = b.employee_id && req.user.permissions?.attendance?.approve ? Number(b.employee_id) : myEmp?.id;
  if (!employeeId) return res.status(400).json({ error: 'Employee profile not found' });

  const nowTime = new Date().toTimeString().slice(0, 5);
  const existing = await db.get('SELECT * FROM attendance WHERE employee_id = ? AND att_date = ?', employeeId, today);

  if (b.mode === 'check_out' && existing) {
    await db.run('UPDATE attendance SET check_out = ? WHERE id = ?', b.check_out || nowTime, existing.id);
  } else if (existing) {
    await db.run(`
      UPDATE attendance SET status = COALESCE(?, status), check_in = COALESCE(?, check_in), check_out = COALESCE(?, check_out),
                            leave_reason = COALESCE(?, leave_reason), leave_approval_status = COALESCE(?, leave_approval_status)
      WHERE id = ?
    `, b.status || null, b.check_in || null, b.check_out || null, b.leave_reason || null, b.leave_approval_status || null, existing.id);
  } else {
    const status = b.status || 'present';
    const leaveApproval = status === 'leave' ? 'pending' : 'none';
    await db.run(`
      INSERT INTO attendance (employee_id, att_date, status, check_in, check_out, leave_reason, leave_approval_status, marked_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, employeeId, today, status, status === 'leave' ? null : (b.check_in || nowTime), b.check_out || null, b.leave_reason || null, leaveApproval, req.user.id);
    if (status === 'leave') {
      await createNotification(db, { category: 'employee', title: 'Leave Request', message: `${req.user.full_name} applied for leave on ${today}.` });
    }
  }
  res.json({ record: await db.get('SELECT * FROM attendance WHERE employee_id = ? AND att_date = ?', employeeId, today) });
}));

router.post('/attendance/:id/leave-decision', requireAuth, requirePermission('attendance', 'approve'), asyncHandler(async (req, res) => {
  const { decision } = req.body || {};
  if (!['approved', 'rejected'].includes(decision)) return res.status(400).json({ error: 'Decision must be approved or rejected' });
  const db = getDb();
  await db.run('UPDATE attendance SET leave_approval_status = ? WHERE id = ?', decision, Number(req.params.id));
  res.json({ ok: true });
}));

// --- SALARY ---
router.get('/salary', requireAuth, requirePermission('salary', 'view'), asyncHandler(async (req, res) => {
  const db = getDb();
  const { month } = req.query;
  let sql = `
    SELECT sr.*, e.employee_code, e.designation, u.full_name
    FROM salary_records sr
    JOIN employees e ON e.id = sr.employee_id
    JOIN users u ON u.id = e.user_id
    WHERE 1=1
  `;
  const params = [];
  if (month) {
    sql += ' AND sr.salary_month = ?';
    params.push(month);
  }
  sql += ' ORDER BY sr.salary_month DESC, sr.id DESC';
  res.json({ salaries: await db.all(sql, ...params) });
}));

router.post('/salary', requireAuth, requirePermission('salary', 'add'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  if (!b.employee_id || !b.salary_month) {
    return res.status(400).json({ error: 'employee_id and salary_month (YYYY-MM) are required' });
  }
  const db = getDb();
  const emp = await db.get('SELECT * FROM employees WHERE id = ?', Number(b.employee_id));
  if (!emp) return res.status(404).json({ error: 'Employee not found' });

  const basic = Number(b.basic_salary ?? emp.basic_salary);
  const allowances = Number(b.allowances ?? emp.allowances);
  const bonus = Number(b.bonus || 0);
  const deductions = Number(b.deductions || 0);
  const advance = Number(b.advance_adjusted || 0);
  const net = Math.max(0, basic + allowances + bonus - deductions - advance);
  const paid = Number(b.paid_amount ?? net);
  const status = paid >= net ? 'paid' : paid > 0 ? 'partial' : 'pending';

  await db.run(`
    INSERT INTO salary_records (employee_id, salary_month, basic_salary, allowances, bonus, deductions, advance_adjusted, net_salary, paid_amount, payment_status, paid_date, payment_mode, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(employee_id, salary_month) DO UPDATE SET
      basic_salary=excluded.basic_salary, allowances=excluded.allowances, bonus=excluded.bonus,
      deductions=excluded.deductions, advance_adjusted=excluded.advance_adjusted, net_salary=excluded.net_salary,
      paid_amount=excluded.paid_amount, payment_status=excluded.payment_status, paid_date=excluded.paid_date, payment_mode=excluded.payment_mode, notes=excluded.notes
  `, emp.id, b.salary_month, basic, allowances, bonus, deductions, advance, net, paid, status, paid > 0 ? (b.paid_date || new Date().toISOString().slice(0, 10)) : null, b.payment_mode || 'bank', b.notes || null, req.user.id);

  await logAudit(db, { user: req.user, module: 'salary', action: 'record', entityType: 'employee', entityId: emp.id, details: `Salary ${b.salary_month}: ₹${net}` });
  res.status(201).json({ record: await db.get('SELECT * FROM salary_records WHERE employee_id = ? AND salary_month = ?', emp.id, b.salary_month) });
}));

export default router;
