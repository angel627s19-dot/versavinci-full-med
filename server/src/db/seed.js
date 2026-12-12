import bcrypt from 'bcryptjs';

export const MODULES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'medicines', label: 'Medicine Management' },
  { key: 'categories', label: 'Category Management' },
  { key: 'manufacturers', label: 'Manufacturer Management' },
  { key: 'suppliers', label: 'Supplier Management' },
  { key: 'purchases', label: 'Purchase Management' },
  { key: 'purchase_approval', label: 'Purchase Approval' },
  { key: 'stock', label: 'Stock & Inventory' },
  { key: 'pos', label: 'POS Billing & Sales' },
  { key: 'sales_cancel', label: 'Sales Cancellation' },
  { key: 'customers', label: 'Customer Management' },
  { key: 'sales_returns', label: 'Sales Return' },
  { key: 'purchase_returns', label: 'Purchase Return' },
  { key: 'expiry', label: 'Expiry Management' },
  { key: 'payments', label: 'Payment Management' },
  { key: 'expenses', label: 'Expense Management' },
  { key: 'employees', label: 'Employee Management' },
  { key: 'attendance', label: 'Attendance Management' },
  { key: 'salary', label: 'Salary Management' },
  { key: 'barcodes', label: 'Barcode Management' },
  { key: 'gst', label: 'GST & Tax Management' },
  { key: 'reports', label: 'Reports & Analytics' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'audit_logs', label: 'Audit Logs' },
  { key: 'backup', label: 'Backup & Restore' },
  { key: 'settings', label: 'Settings' },
];

export const ACTIONS = ['view', 'add', 'edit', 'delete', 'approve', 'print', 'export'];

const ROLE_DEFINITIONS = [
  { name: 'Admin', panel_type: 'admin', description: 'Full store control across all modules, settings, employees, and financials.' },
  { name: 'Super Admin', panel_type: 'super_admin', description: 'Optional multi-branch owner account with consolidated store oversight.' },
  { name: 'Manager', panel_type: 'employee', description: 'Oversee daily store operations, review sales/purchases, approve returns & discounts.' },
  { name: 'Cashier', panel_type: 'employee', description: 'Create customer bills, accept payments, print invoices, handle permitted returns.' },
  { name: 'Sales Employee', panel_type: 'employee', description: 'Assist customers, search medicines, check availability, create sales if authorized.' },
  { name: 'Inventory Manager', panel_type: 'employee', description: 'Maintain batch stock, receive goods, update stock, check expiry & damaged items.' },
  { name: 'Purchase Employee', panel_type: 'employee', description: 'Prepare purchase entries, record supplier invoices and submit for approval.' },
  { name: 'Accountant', panel_type: 'employee', description: 'Record payments, supplier balances, customer dues, expenses and financial reports.' },
  { name: 'Store Assistant', panel_type: 'employee', description: 'Assist with shelf arrangement, physical stock checking, expiry checks & requests.' },
];

// Based on Section 7: Suggested Default Permission Matrix
const MATRIX = {
  Manager: {
    dashboard: ['view', 'export'],
    medicines: ['view', 'add', 'edit', 'delete', 'export'],
    categories: ['view', 'add', 'edit'],
    manufacturers: ['view', 'add', 'edit'],
    suppliers: ['view', 'add', 'edit'],
    purchases: ['view', 'add', 'edit', 'print'],
    purchase_approval: ['view', 'approve'],
    stock: ['view', 'add', 'edit', 'approve', 'export'],
    pos: ['view', 'add', 'edit', 'print'],
    sales_cancel: ['view', 'approve'],
    customers: ['view', 'add', 'edit', 'print'],
    sales_returns: ['view', 'add', 'approve', 'print'],
    purchase_returns: ['view', 'add', 'approve'],
    expiry: ['view', 'add', 'edit', 'export'],
    payments: ['view', 'add', 'print'],
    expenses: ['view', 'add', 'edit'],
    employees: ['view'],
    attendance: ['view', 'add', 'edit', 'approve'],
    barcodes: ['view', 'add', 'print'],
    gst: ['view'],
    reports: ['view', 'print', 'export'],
    notifications: ['view', 'edit'],
    audit_logs: ['view'],
  },
  Cashier: {
    dashboard: ['view'],
    medicines: ['view'],
    stock: ['view'],
    pos: ['view', 'add', 'print'],
    customers: ['view', 'add', 'print'],
    sales_returns: ['view', 'add', 'print'],
    expiry: ['view'],
    payments: ['view', 'add', 'print'],
    attendance: ['view', 'add'],
    notifications: ['view', 'edit'],
  },
  'Sales Employee': {
    dashboard: ['view'],
    medicines: ['view'],
    stock: ['view'],
    pos: ['view', 'add', 'print'],
    customers: ['view', 'add'],
    suppliers: ['view'],
    expiry: ['view'],
    attendance: ['view', 'add'],
    notifications: ['view', 'edit'],
  },
  'Inventory Manager': {
    dashboard: ['view'],
    medicines: ['view', 'add', 'edit', 'export'],
    categories: ['view', 'add', 'edit'],
    manufacturers: ['view', 'add', 'edit'],
    suppliers: ['view', 'add', 'edit'],
    purchases: ['view', 'add', 'edit', 'print'],
    purchase_approval: ['view', 'approve'],
    purchase_returns: ['view', 'add'],
    stock: ['view', 'add', 'edit', 'delete', 'export'],
    customers: ['view'],
    expiry: ['view', 'add', 'edit', 'delete', 'export'],
    barcodes: ['view', 'add', 'print'],
    attendance: ['view', 'add'],
    notifications: ['view', 'edit'],
  },
  'Purchase Employee': {
    dashboard: ['view'],
    medicines: ['view', 'add'],
    suppliers: ['view', 'add', 'edit'],
    purchases: ['view', 'add', 'edit', 'print'],
    purchase_returns: ['view', 'add'],
    stock: ['view'],
    expiry: ['view'],
    attendance: ['view', 'add'],
    notifications: ['view', 'edit'],
  },
  Accountant: {
    dashboard: ['view', 'export'],
    medicines: ['view'],
    stock: ['view'],
    purchases: ['view'],
    customers: ['view', 'print'],
    suppliers: ['view', 'print'],
    payments: ['view', 'add', 'edit', 'print', 'export'],
    expenses: ['view', 'add', 'edit', 'delete', 'export'],
    gst: ['view', 'edit', 'export'],
    reports: ['view', 'print', 'export'],
    salary: ['view', 'add', 'edit', 'print'],
    attendance: ['view', 'add'],
    notifications: ['view', 'edit'],
  },
  'Store Assistant': {
    dashboard: ['view'],
    medicines: ['view'],
    stock: ['view', 'add'],
    expiry: ['view', 'add'],
    attendance: ['view', 'add'],
    notifications: ['view', 'edit'],
  },
};

function addDaysIso(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function seedDatabase(db) {
  const existingRoles = await db.get('SELECT COUNT(*) as cnt FROM roles');
  if (Number(existingRoles.cnt) > 0) return;

  await db.transaction(async (tx) => {
    // 1. Branches
    await tx.run(`INSERT INTO branches (name, code, address, phone, gstin) VALUES (?, ?, ?, ?, ?)`,
      'MedCare Pharmacy - Main Branch',
      'MAIN-01',
      '42 MG Road, Sector 14, Bengaluru - 560001',
      '+91 98765 43210',
      '29ABCDE1234F1Z5'
    );
    await tx.run(`INSERT INTO branches (name, code, address, phone, gstin) VALUES (?, ?, ?, ?, ?)`,
      'MedCare Pharmacy - City Clinic Branch',
      'CLINIC-02',
      '18 Residency Road, Bengaluru - 560025',
      '+91 98765 43211',
      '29ABCDE1234F1Z5'
    );

    // 2. Roles & Permissions
    const roleIds = {};
    for (const r of ROLE_DEFINITIONS) {
      const res = await tx.run('INSERT INTO roles (name, panel_type, description) VALUES (?, ?, ?)', r.name, r.panel_type, r.description);
      roleIds[r.name] = Number(res.lastInsertRowid);
    }

    const permIds = {};
    for (const m of MODULES) {
      for (const a of ACTIONS) {
        const res = await tx.run('INSERT INTO permissions (module_key, action_key, label) VALUES (?, ?, ?)', m.key, a, `${m.label}: ${a}`);
        permIds[`${m.key}:${a}`] = Number(res.lastInsertRowid);
      }
    }

    for (const adminRole of ['Admin', 'Super Admin']) {
      for (const pid of Object.values(permIds)) {
        await tx.run('INSERT INTO role_permissions (role_id, permission_id, allowed) VALUES (?, ?, 1)', roleIds[adminRole], pid);
      }
    }
    for (const [roleName, modMap] of Object.entries(MATRIX)) {
      const rId = roleIds[roleName];
      for (const [modKey, acts] of Object.entries(modMap)) {
        for (const act of acts) {
          const pid = permIds[`${modKey}:${act}`];
          if (pid) await tx.run('INSERT INTO role_permissions (role_id, permission_id, allowed) VALUES (?, ?, 1)', rId, pid);
        }
      }
    }

    // 3. Users & Employees
    const hash = bcrypt.hashSync('password123', 10);
    const demoUsers = [
      { username: 'admin', email: 'admin@medcare.local', name: 'Dr. Aarav Mehta (Admin)', phone: '9876500001', role: 'Admin', code: 'EMP-001', desig: 'Store Administrator', salary: 45000, allow: 8000 },
      { username: 'manager', email: 'manager@medcare.local', name: 'Priya Nair', phone: '9876500002', role: 'Manager', code: 'EMP-002', desig: 'Store Manager', salary: 35000, allow: 5000 },
      { username: 'cashier', email: 'cashier@medcare.local', name: 'Rohan Sharma', phone: '9876500003', role: 'Cashier', code: 'EMP-003', desig: 'POS Cashier', salary: 20000, allow: 2500 },
      { username: 'inventory', email: 'inventory@medcare.local', name: 'Sneha Kulkarni', phone: '9876500004', role: 'Inventory Manager', code: 'EMP-004', desig: 'Inventory Manager', salary: 26000, allow: 3500 },
      { username: 'accountant', email: 'accountant@medcare.local', name: 'Vikram Patel', phone: '9876500005', role: 'Accountant', code: 'EMP-005', desig: 'Senior Accountant', salary: 30000, allow: 4000 },
    ];

    const userIds = {};
    const empIds = {};
    for (const u of demoUsers) {
      const uRes = await tx.run(
        'INSERT INTO users (username, email, password_hash, full_name, phone, role_id, branch_id, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
        u.username, u.email, hash, u.name, u.phone, roleIds[u.role], 1
      );
      const uid = Number(uRes.lastInsertRowid);
      userIds[u.username] = uid;
      const eRes = await tx.run(
        'INSERT INTO employees (user_id, employee_code, designation, joining_date, basic_salary, allowances, address, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        uid, u.code, u.desig, '2024-04-01', u.salary, u.allow, 'Bengaluru', 'active'
      );
      empIds[u.username] = Number(eRes.lastInsertRowid);
    }

    // 4. Categories & Manufacturers
    const categories = [
      ['Analgesics & Antipyretics', 'Pain relief and fever medicines'],
      ['Antibiotics', 'Prescription antibacterial medicines'],
      ['Cardiology & BP', 'Hypertension and cardiac care'],
      ['Diabetes Care', 'Oral hypoglycemics and insulin'],
      ['Gastrointestinal', 'Antacids, PPIs, and digestive care'],
      ['Vitamins & Supplements', 'Multivitamins, minerals, and immunity'],
      ['Respiratory & Allergy', 'Antihistamines, inhalers, and cough syrups'],
    ];
    const catIds = [];
    for (const [n, d] of categories) {
      catIds.push(Number((await tx.run('INSERT INTO categories (name, description) VALUES (?, ?)', n, d)).lastInsertRowid));
    }

    const manufacturers = [
      ['Cipla Ltd', 'Rajesh Verma', '9820011223', 'orders@cipla.example', 'Mumbai, MH', '27AAACC1234A1Z1'],
      ['Sun Pharmaceutical', 'Anita Desai', '9820011224', 'sales@sunpharma.example', 'Vadodara, GJ', '24AAACS5678B1Z2'],
      ['Dr. Reddy\'s Laboratories', 'Suresh Rao', '9849011225', 'supply@drreddys.example', 'Hyderabad, TS', '36AAACD9012C1Z3'],
      ['Abbott Healthcare', 'Meera Iyer', '9811011226', 'care@abbott.example', 'New Delhi, DL', '07AAACA3456D1Z4'],
      ['GSK Pharmaceuticals', 'Karan Singh', '9820011227', 'trade@gsk.example', 'Mumbai, MH', '27AAACG7890E1Z5'],
    ];
    const mfgIds = [];
    for (const m of manufacturers) {
      mfgIds.push(Number((await tx.run('INSERT INTO manufacturers (company_name, contact_person, mobile, email, address, gst_number) VALUES (?, ?, ?, ?, ?, ?)', ...m)).lastInsertRowid));
    }

    // 5. Suppliers
    const sup1 = Number((await tx.run(
      'INSERT INTO suppliers (name, contact_person, mobile, email, address, gst_number, opening_balance, current_balance) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'Apollo Pharma Distributors', 'Mahesh Gupta', '9900112233', 'billing@apollodist.example', 'Chamarajpet, Bengaluru', '29AABCA1122K1Z8', 5000, 12500
    )).lastInsertRowid);
    await tx.run(
      'INSERT INTO suppliers (name, contact_person, mobile, email, address, gst_number, opening_balance, current_balance) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      'MedLink Wholesale Agencies', 'Deepak Jain', '9900112244', 'accounts@medlink.example', 'Yeshwanthpur, Bengaluru', '29AABCM3344L1Z9', 0, 4200
    );

    // 6. Medicines (prices stored per piece/unit; unified stock tracked in pieces)
    const meds = [
      { code: 'MED-1001', barcode: '8901234560011', name: 'Dolo 650', generic: 'Paracetamol 650mg', brand: 'Micro Labs', cat: catIds[0], mfg: mfgIds[0], comp: 'Paracetamol IP 650mg', form: 'Tablet', hsn: '30049099', units: 10, pPrice: 2.2, sPrice: 3.0, wPrice: 2.6, mrp: 3.4, gst: 5, min: 30, rack: 'A-01', rx: 0 },
      { code: 'MED-1002', barcode: '8901234560028', name: 'Augmentin 625 Duo', generic: 'Amoxicillin + Clavulanic Acid', brand: 'GSK', cat: catIds[1], mfg: mfgIds[4], comp: 'Amoxicillin 500mg + Clavulanic Acid 125mg', form: 'Tablet', hsn: '30041030', units: 10, pPrice: 14.5, sPrice: 19.5, wPrice: 16.5, mrp: 22.3, gst: 5, min: 20, rack: 'B-04', rx: 1 },
      { code: 'MED-1003', barcode: '8901234560035', name: 'Pan-D Capsule', generic: 'Pantoprazole + Domperidone', brand: 'Alkem', cat: catIds[4], mfg: mfgIds[1], comp: 'Pantoprazole 40mg + Domperidone 30mg', form: 'Capsule', hsn: '30049099', units: 10, pPrice: 13.0, sPrice: 18.5, wPrice: 15.5, mrp: 21.0, gst: 5, min: 25, rack: 'C-02', rx: 0 },
      { code: 'MED-1004', barcode: '8901234560042', name: 'Telma 40', generic: 'Telmisartan 40mg', brand: 'Glenmark', cat: catIds[2], mfg: mfgIds[2], comp: 'Telmisartan IP 40mg', form: 'Tablet', hsn: '30049099', units: 10, pPrice: 16.5, sPrice: 21.5, wPrice: 18.5, mrp: 23.8, gst: 5, min: 15, rack: 'D-01', rx: 1 },
      { code: 'MED-1005', barcode: '8901234560059', name: 'Glycomet-GP 2', generic: 'Glimepiride + Metformin', brand: 'USV', cat: catIds[3], mfg: mfgIds[3], comp: 'Glimepiride 2mg + Metformin 500mg SR', form: 'Tablet', hsn: '30049099', units: 10, pPrice: 9.8, sPrice: 13.2, wPrice: 11.2, mrp: 14.8, gst: 5, min: 20, rack: 'D-05', rx: 1 },
      { code: 'MED-1006', barcode: '8901234560066', name: 'Benadryl Cough Syrup 150ml', generic: 'Diphenhydramine + Ammonium Chloride', brand: 'Johnson & Johnson', cat: catIds[6], mfg: mfgIds[3], comp: 'Diphenhydramine 14.08mg / 5ml', form: 'Syrup', hsn: '30049099', units: 1, pPrice: 92.0, sPrice: 125.0, wPrice: 105.0, mrp: 135.0, gst: 5, min: 15, rack: 'E-03', rx: 0 },
      { code: 'MED-1007', barcode: '8901234560073', name: 'Becosules Capsules', generic: 'B-Complex + Vitamin C', brand: 'Pfizer', cat: catIds[5], mfg: mfgIds[0], comp: 'Vitamin B-Complex + Ascorbic Acid', form: 'Capsule', hsn: '30045020', units: 10, pPrice: 3.6, sPrice: 4.8, wPrice: 4.1, mrp: 5.4, gst: 5, min: 25, rack: 'F-01', rx: 0 },
      { code: 'MED-1008', barcode: '8901234560080', name: 'Azithral 500', generic: 'Azithromycin 500mg', brand: 'Alembic', cat: catIds[1], mfg: mfgIds[1], comp: 'Azithromycin IP 500mg', form: 'Tablet', hsn: '30042064', units: 5, pPrice: 16.8, sPrice: 22.4, wPrice: 19.0, mrp: 24.8, gst: 5, min: 20, rack: 'B-02', rx: 1 },
    ];
    const medIds = [];
    for (const m of meds) {
      const r = await tx.run(`
        INSERT INTO medicines (medicine_code, barcode, name, generic_name, brand_name, category_id, manufacturer_id, composition, dosage_form, hsn_code, units_per_pack, pack_purchase_price, pack_retail_price, pack_wholesale_price, pack_mrp, purchase_price, selling_price, wholesale_price, mrp, gst_rate, min_stock, rack_location, is_prescription_required)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        m.code, m.barcode, m.name, m.generic, m.brand, m.cat, m.mfg, m.comp, m.form, m.hsn,
        m.units, Number((m.pPrice * m.units).toFixed(2)), Number((m.sPrice * m.units).toFixed(2)), Number((m.wPrice * m.units).toFixed(2)), Number((m.mrp * m.units).toFixed(2)),
        m.pPrice, m.sPrice, m.wPrice, m.mrp, m.gst, m.min, m.rack, m.rx
      );
      medIds.push(Number(r.lastInsertRowid));
    }

    // 7. Batches
    const batches = [
      [medIds[0], 'DL24-A1', addDaysIso(-180), addDaysIso(365), 140, 0, 2.2, 3.0, 2.6, 3.4, 10, 22, 30, 26, 34, 0],
      [medIds[0], 'DL23-OLD', addDaysIso(-500), addDaysIso(-15), 18, 0, 2.0, 2.8, 2.4, 3.2, 10, 20, 28, 24, 32, 0],
      [medIds[1], 'AUG-902', addDaysIso(-120), addDaysIso(240), 45, 0, 14.5, 19.5, 16.5, 22.3, 10, 145, 195, 165, 223, 0],
      [medIds[2], 'PD-441', addDaysIso(-200), addDaysIso(22), 32, 0, 13.0, 18.5, 15.5, 21.0, 10, 130, 185, 155, 210, 0],
      [medIds[2], 'PD-550', addDaysIso(-60), addDaysIso(400), 65, 0, 13.2, 18.5, 15.5, 21.0, 10, 132, 185, 155, 210, 0],
      [medIds[3], 'TM-108', addDaysIso(-150), addDaysIso(52), 28, 0, 16.5, 21.5, 18.5, 23.8, 10, 165, 215, 185, 238, 0],
      [medIds[4], 'GL-772', addDaysIso(-90), addDaysIso(80), 8, 0, 9.8, 13.2, 11.2, 14.8, 10, 98, 132, 112, 148, 0],
      [medIds[5], 'BN-311', addDaysIso(-100), addDaysIso(290), 22, 1, 92.0, 125.0, 105.0, 135.0, 1, 92, 125, 105, 135, 0],
      [medIds[6], 'BC-819', addDaysIso(-70), addDaysIso(320), 95, 0, 3.6, 4.8, 4.1, 5.4, 10, 36, 48, 41, 54, 0],
      [medIds[7], 'AZ-204', addDaysIso(-110), addDaysIso(190), 0, 0, 16.8, 22.4, 19.0, 24.8, 5, 84, 112, 95, 124, 0],
    ];
    const batchIds = [];
    for (const b of batches) {
      const r = await tx.run(`
        INSERT INTO medicine_batches (medicine_id, branch_id, batch_number, mfg_date, expiry_date, quantity, damaged_quantity, purchase_rate, selling_price, wholesale_price, mrp, units_per_pack, pack_purchase_rate, pack_retail_price, pack_wholesale_price, pack_mrp, is_blocked)
        VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, ...b);
      batchIds.push(Number(r.lastInsertRowid));
    }

    // 8. Customers
    const cust1 = Number((await tx.run('INSERT INTO customers (name, mobile, email, address, opening_balance, current_due) VALUES (?, ?, ?, ?, ?, ?)', 'Arjun Krishnan', '9845012345', 'arjun.k@example.com', 'Indiranagar, Bengaluru', 0, 420)).lastInsertRowid);
    const cust2 = Number((await tx.run('INSERT INTO customers (name, mobile, email, address, opening_balance, current_due) VALUES (?, ?, ?, ?, ?, ?)', 'Lakshmi Narayanan', '9845098765', 'lakshmi.n@example.com', 'Jayanagar, Bengaluru', 0, 0)).lastInsertRowid);

    // 9. Sample Purchase & Purchase Items
    const today = addDaysIso(0);
    const p1 = Number((await tx.run(`
      INSERT INTO purchases (purchase_invoice_no, supplier_invoice_ref, supplier_id, purchase_date, status, subtotal, discount_amount, tax_amount, total_amount, paid_amount, balance_amount, created_by, approved_by)
      VALUES (?, ?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?)
    `, 'PUR-2026-0001', 'APL/26/8812', sup1, addDaysIso(-5), 15000, 300, 1764, 16464, 8964, 7500, userIds.inventory, userIds.admin)).lastInsertRowid);

    await tx.run(`
      INSERT INTO purchase_items (purchase_id, medicine_id, batch_id, batch_number, mfg_date, expiry_date, quantity, free_quantity, purchase_rate, mrp, selling_price, discount_percent, gst_rate, tax_amount, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, p1, medIds[0], batchIds[0], 'DL24-A1', addDaysIso(-180), addDaysIso(365), 150, 10, 2.2, 3.4, 3.0, 0, 5, 396, 3696);

    // 10. Sample Sales & Sale Items
    const s1 = Number((await tx.run(`
      INSERT INTO sales (invoice_no, customer_id, customer_name, sale_date, subtotal, discount_percent, discount_amount, cgst_amount, sgst_amount, igst_amount, tax_amount, round_off, grand_total, paid_amount, due_amount, payment_mode, payment_status, status, created_by)
      VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, 0, ?, 0, ?, ?, ?, 'upi', 'partial', 'completed', ?)
    `, 'INV-2026-0001', cust1, 'Arjun Krishnan', `${today} 10:15:00`, 875.0, 52.5, 52.5, 105.0, 980.0, 560.0, 420.0, userIds.cashier)).lastInsertRowid);

    await tx.run(`
      INSERT INTO sale_items (sale_id, medicine_id, batch_id, batch_number, expiry_date, quantity, unit_price, mrp, purchase_rate, discount_percent, gst_rate, cgst_amount, sgst_amount, igst_amount, tax_amount, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 5, ?, ?, 0, ?, ?)
    `, s1, medIds[1], batchIds[2], 'AUG-902', addDaysIso(240), 4, 19.5, 22.3, 14.5, 1.95, 1.95, 3.9, 81.9);

    const s2 = Number((await tx.run(`
      INSERT INTO sales (invoice_no, customer_id, customer_name, sale_date, subtotal, discount_percent, discount_amount, cgst_amount, sgst_amount, igst_amount, tax_amount, round_off, grand_total, paid_amount, due_amount, payment_mode, payment_status, status, created_by)
      VALUES (?, ?, ?, ?, ?, 5, ?, ?, ?, 0, ?, 0, ?, ?, 0, 'cash', 'paid', 'completed', ?)
    `, 'INV-2026-0002', cust2, 'Lakshmi Narayanan', `${addDaysIso(-1)} 16:40:00`, 515.0, 25.75, 29.36, 29.36, 58.72, 548.0, 548.0, userIds.cashier)).lastInsertRowid);

    await tx.run(`
      INSERT INTO sale_items (sale_id, medicine_id, batch_id, batch_number, expiry_date, quantity, unit_price, mrp, purchase_rate, discount_percent, gst_rate, cgst_amount, sgst_amount, igst_amount, tax_amount, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 5, 5, ?, ?, 0, ?, ?)
    `, s2, medIds[2], batchIds[4], 'PD-550', addDaysIso(400), 2, 18.5, 21.0, 13.2, 0.88, 0.88, 1.76, 36.91);

    // 11. Payments & Expenses
    await tx.run(`
      INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, transaction_ref, payment_date, notes, created_by)
      VALUES (?, 'customer', ?, 'sale', ?, 'in', 'upi', 560, 'UPI-99182736', ?, 'Partial payment at POS', ?)
    `, 'RCP-2026-0001', cust1, s1, today, userIds.cashier);

    await tx.run(`
      INSERT INTO payments (receipt_no, party_type, party_id, reference_type, reference_id, payment_direction, payment_mode, amount, transaction_ref, payment_date, notes, created_by)
      VALUES (?, 'supplier', ?, 'purchase', ?, 'out', 'bank', 8964, 'NEFT-772211', ?, 'Initial settlement', ?)
    `, 'PAY-2026-0001', sup1, p1, addDaysIso(-5), userIds.accountant);

    await tx.run(`INSERT INTO expenses (category, expense_date, amount, payment_mode, payee, description, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      'Rent', addDaysIso(-3), 18000, 'bank', 'MG Road Properties', 'Monthly pharmacy shop rent', userIds.accountant
    );
    await tx.run(`INSERT INTO expenses (category, expense_date, amount, payment_mode, payee, description, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      'Electricity', addDaysIso(-2), 2450, 'upi', 'BESCOM', 'Store electricity & cold storage', userIds.accountant
    );

    // 12. Stock Transactions
    await tx.run(`
      INSERT INTO stock_transactions (medicine_id, batch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, medIds[0], batchIds[0], 'purchase_in', 160, 160, 'purchase', p1, 'Initial purchase receipt', userIds.inventory);
    await tx.run(`
      INSERT INTO stock_transactions (medicine_id, batch_id, txn_type, quantity_change, balance_after, reference_type, reference_id, notes, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, medIds[1], batchIds[2], 'sale_out', -4, 45, 'sale', s1, 'Sold via INV-2026-0001', userIds.cashier);

    // 13. Attendance & Salary
    await tx.run(`INSERT INTO attendance (employee_id, att_date, status, check_in, marked_by) VALUES (?, ?, 'present', '09:02', ?)`, empIds.cashier, today, userIds.cashier);
    await tx.run(`INSERT INTO attendance (employee_id, att_date, status, check_in, marked_by) VALUES (?, ?, 'present', '08:55', ?)`, empIds.inventory, today, userIds.inventory);
    await tx.run(`INSERT INTO salary_records (employee_id, salary_month, basic_salary, allowances, bonus, deductions, net_salary, paid_amount, payment_status, paid_date, payment_mode, created_by) VALUES (?, ?, 20000, 2500, 1000, 500, 23000, 23000, 'paid', ?, 'bank', ?)`,
      empIds.cashier, today.slice(0, 7), addDaysIso(-2), userIds.admin
    );

    // 14. Notifications & Audit Logs
    await tx.run(`INSERT INTO notifications (category, title, message) VALUES ('expiry', 'Expired Batch Blocked', 'Batch DL23-OLD of Dolo 650 has expired and is blocked from POS billing.')`);
    await tx.run(`INSERT INTO notifications (category, title, message) VALUES ('low_stock', 'Low Stock Alert', 'Glycomet-GP 2 (8 left) and Azithral 500 (0 left) are below minimum stock.')`);
    await tx.run(`INSERT INTO notifications (category, title, message) VALUES ('expiry', 'Near-Expiry Alert (30 Days)', 'Batch PD-441 of Pan-D Capsule expires in 22 days.')`);
    await tx.run(`INSERT INTO audit_logs (user_id, username, module, action, entity_type, entity_id, details) VALUES (?, 'admin', 'system', 'seed', 'database', 'init', 'Initialized default store data and RBAC permissions')`, userIds.admin);

    // 15. Store Settings
    const settings = [
      ['store_name', 'MedCare Pharmacy & Surgicals'],
      ['store_tagline', '24x7 Trusted Community Medical Store'],
      ['store_address', '42 MG Road, Sector 14, Bengaluru - 560001'],
      ['store_phone', '+91 98765 43210'],
      ['store_email', 'care@medcarepharmacy.in'],
      ['store_gstin', '29ABCDE1234F1Z5'],
      ['drug_license_no', 'KA-BLR-20B-2024-88412 / 21B-88413'],
      ['invoice_prefix', 'INV-2026-'],
      ['purchase_prefix', 'PUR-2026-'],
      ['currency_symbol', '₹'],
      ['currency_code', 'INR'],
      ['default_gst_mode', 'intra_state'],
      ['near_expiry_days', '90'],
      ['session_timeout_minutes', '480'],
      ['auto_backup_enabled', 'true'],
      ['invoice_footer_note', 'Get well soon! Consult a licensed physician for prescription medicines. Goods once sold with broken seal cannot be returned.'],
    ];
    for (const [k, v] of settings) {
      await tx.run('INSERT INTO settings (setting_key, setting_value) VALUES (?, ?)', k, v);
    }
  });
}
