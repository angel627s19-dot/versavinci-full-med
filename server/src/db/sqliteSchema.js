export const SQLITE_SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  address TEXT,
  phone TEXT,
  gstin TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  panel_type TEXT NOT NULL DEFAULT 'employee', -- 'admin' | 'employee' | 'super_admin'
  description TEXT,
  is_system INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  branch_id INTEGER REFERENCES branches(id),
  is_active INTEGER NOT NULL DEFAULT 1,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  module_key TEXT NOT NULL,
  action_key TEXT NOT NULL, -- view, add, edit, delete, approve, print, export
  label TEXT NOT NULL,
  UNIQUE(module_key, action_key)
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  allowed INTEGER NOT NULL DEFAULT 1,
  UNIQUE(role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  allowed INTEGER NOT NULL DEFAULT 1, -- 1 allow override, 0 deny override
  UNIQUE(user_id, permission_id)
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  image_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS manufacturers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_name TEXT NOT NULL UNIQUE,
  contact_person TEXT,
  mobile TEXT,
  email TEXT,
  address TEXT,
  gst_number TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS medicines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medicine_code TEXT NOT NULL UNIQUE,
  barcode TEXT UNIQUE,
  name TEXT NOT NULL,
  generic_name TEXT,
  brand_name TEXT,
  category_id INTEGER REFERENCES categories(id),
  manufacturer_id INTEGER REFERENCES manufacturers(id),
  composition TEXT,
  dosage_form TEXT NOT NULL DEFAULT 'Tablet', -- Tablet, Capsule, Syrup, Injection, Ointment, Drops, Other
  description TEXT,
  hsn_code TEXT DEFAULT '3004',
  purchase_price REAL NOT NULL DEFAULT 0,
  selling_price REAL NOT NULL DEFAULT 0,
  mrp REAL NOT NULL DEFAULT 0,
  gst_rate REAL NOT NULL DEFAULT 12,
  min_stock INTEGER NOT NULL DEFAULT 10,
  units_per_pack INTEGER NOT NULL DEFAULT 10,
  pack_purchase_price REAL NOT NULL DEFAULT 0,
  pack_retail_price REAL NOT NULL DEFAULT 0,
  pack_wholesale_price REAL NOT NULL DEFAULT 0,
  pack_mrp REAL NOT NULL DEFAULT 0,
  wholesale_price REAL NOT NULL DEFAULT 0,
  custom_price REAL,
  rack_location TEXT,
  is_prescription_required INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS medicine_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  branch_id INTEGER DEFAULT 1 REFERENCES branches(id),
  batch_number TEXT NOT NULL,
  mfg_date TEXT,
  expiry_date TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  damaged_quantity INTEGER NOT NULL DEFAULT 0,
  purchase_rate REAL NOT NULL DEFAULT 0,
  selling_price REAL NOT NULL DEFAULT 0,
  wholesale_price REAL NOT NULL DEFAULT 0,
  custom_price REAL,
  mrp REAL NOT NULL DEFAULT 0,
  units_per_pack INTEGER NOT NULL DEFAULT 10,
  pack_purchase_rate REAL NOT NULL DEFAULT 0,
  pack_retail_price REAL NOT NULL DEFAULT 0,
  pack_wholesale_price REAL NOT NULL DEFAULT 0,
  pack_mrp REAL NOT NULL DEFAULT 0,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(medicine_id, branch_id, batch_number)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact_person TEXT,
  mobile TEXT,
  email TEXT,
  address TEXT,
  gst_number TEXT,
  opening_balance REAL NOT NULL DEFAULT 0,
  current_balance REAL NOT NULL DEFAULT 0, -- positive means store owes supplier
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_invoice_no TEXT NOT NULL UNIQUE,
  supplier_invoice_ref TEXT,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  branch_id INTEGER DEFAULT 1 REFERENCES branches(id),
  purchase_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received', -- 'ordered' | 'pending_approval' | 'received' | 'cancelled'
  subtotal REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  balance_amount REAL NOT NULL DEFAULT 0,
  invoice_file_url TEXT,
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER REFERENCES medicine_batches(id),
  batch_number TEXT NOT NULL,
  mfg_date TEXT,
  expiry_date TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  free_quantity INTEGER NOT NULL DEFAULT 0,
  pack_quantity REAL DEFAULT 0,
  units_per_pack INTEGER NOT NULL DEFAULT 1,
  pack_rate REAL DEFAULT 0,
  pack_mrp REAL DEFAULT 0,
  pack_retail_price REAL DEFAULT 0,
  pack_wholesale_price REAL DEFAULT 0,
  purchase_rate REAL NOT NULL,
  mrp REAL NOT NULL,
  selling_price REAL NOT NULL DEFAULT 0,
  wholesale_price REAL NOT NULL DEFAULT 0,
  custom_price REAL,
  discount_percent REAL NOT NULL DEFAULT 0,
  gst_rate REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  return_no TEXT NOT NULL UNIQUE,
  purchase_id INTEGER NOT NULL REFERENCES purchases(id),
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
  return_date TEXT NOT NULL,
  reason TEXT,
  total_amount REAL NOT NULL DEFAULT 0,
  credit_adjustment REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'approved', -- 'pending' | 'approved' | 'rejected'
  created_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS purchase_return_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_return_id INTEGER NOT NULL REFERENCES purchase_returns(id) ON DELETE CASCADE,
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER NOT NULL REFERENCES medicine_batches(id),
  quantity INTEGER NOT NULL,
  unit_rate REAL NOT NULL,
  line_total REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  mobile TEXT,
  email TEXT,
  address TEXT,
  opening_balance REAL NOT NULL DEFAULT 0,
  current_due REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  customer_id INTEGER REFERENCES customers(id),
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  branch_id INTEGER DEFAULT 1 REFERENCES branches(id),
  sale_date TEXT NOT NULL,
  sale_type TEXT NOT NULL DEFAULT 'retail', -- 'retail' | 'wholesale' | 'custom'
  customer_tier TEXT NOT NULL DEFAULT 'normal', -- 'normal' | 'little_special' | 'more_special' | 'custom'
  subtotal REAL NOT NULL DEFAULT 0,
  discount_percent REAL NOT NULL DEFAULT 0,
  discount_amount REAL NOT NULL DEFAULT 0,
  cgst_amount REAL NOT NULL DEFAULT 0,
  sgst_amount REAL NOT NULL DEFAULT 0,
  igst_amount REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  round_off REAL NOT NULL DEFAULT 0,
  grand_total REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  due_amount REAL NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'cash', -- cash, upi, card, bank, split, credit
  payment_status TEXT NOT NULL DEFAULT 'paid', -- paid, partial, unpaid, voided
  status TEXT NOT NULL DEFAULT 'completed', -- completed, voided
  void_reason TEXT,
  voided_by INTEGER REFERENCES users(id),
  voided_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER NOT NULL REFERENCES medicine_batches(id),
  batch_number TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  price_mode TEXT NOT NULL DEFAULT 'retail', -- 'retail' | 'wholesale' | 'custom'
  unit_price REAL NOT NULL,
  mrp REAL NOT NULL,
  purchase_rate REAL NOT NULL DEFAULT 0,
  discount_percent REAL NOT NULL DEFAULT 0,
  gst_rate REAL NOT NULL DEFAULT 0,
  cgst_amount REAL NOT NULL DEFAULT 0,
  sgst_amount REAL NOT NULL DEFAULT 0,
  igst_amount REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  return_no TEXT NOT NULL UNIQUE,
  sale_id INTEGER NOT NULL REFERENCES sales(id),
  customer_id INTEGER REFERENCES customers(id),
  return_date TEXT NOT NULL,
  reason TEXT,
  condition_status TEXT NOT NULL DEFAULT 'sellable', -- 'sellable' | 'damaged' | 'expired'
  refund_amount REAL NOT NULL DEFAULT 0,
  refund_mode TEXT NOT NULL DEFAULT 'cash',
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
  created_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales_return_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sales_return_id INTEGER NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
  sale_item_id INTEGER REFERENCES sale_items(id),
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER NOT NULL REFERENCES medicine_batches(id),
  quantity INTEGER NOT NULL,
  price_mode TEXT NOT NULL DEFAULT 'retail', -- 'retail' | 'wholesale' | 'custom'
  unit_price REAL NOT NULL,
  line_total REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no TEXT NOT NULL UNIQUE,
  party_type TEXT NOT NULL, -- 'customer' | 'supplier'
  party_id INTEGER, -- customer_id or supplier_id
  reference_type TEXT, -- 'sale' | 'purchase' | 'sales_return' | 'purchase_return' | 'advance' | 'due_collection'
  reference_id INTEGER,
  payment_direction TEXT NOT NULL, -- 'in' | 'out'
  payment_mode TEXT NOT NULL, -- cash, upi, card, bank
  amount REAL NOT NULL,
  transaction_ref TEXT,
  payment_date TEXT NOT NULL,
  notes TEXT,
  is_reversal INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL, -- Rent, Electricity, Salary, Transport, Maintenance, Other
  expense_date TEXT NOT NULL,
  amount REAL NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'cash',
  payee TEXT,
  description TEXT,
  receipt_url TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stock_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medicine_id INTEGER NOT NULL REFERENCES medicines(id),
  batch_id INTEGER REFERENCES medicine_batches(id),
  branch_id INTEGER DEFAULT 1 REFERENCES branches(id),
  txn_type TEXT NOT NULL, -- 'purchase_in' | 'sale_out' | 'sale_void_in' | 'sales_return_in' | 'purchase_return_out' | 'adjustment_in' | 'adjustment_out' | 'damaged' | 'expired_remove' | 'branch_transfer'
  quantity_change INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reference_type TEXT,
  reference_id INTEGER,
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL UNIQUE,
  designation TEXT NOT NULL,
  joining_date TEXT NOT NULL,
  basic_salary REAL NOT NULL DEFAULT 0,
  allowances REAL NOT NULL DEFAULT 0,
  address TEXT,
  emergency_contact TEXT,
  status TEXT NOT NULL DEFAULT 'active' -- 'active' | 'inactive'
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  att_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'present', -- 'present' | 'absent' | 'late' | 'half_day' | 'leave'
  check_in TEXT,
  check_out TEXT,
  leave_reason TEXT,
  leave_approval_status TEXT DEFAULT 'none', -- 'none' | 'pending' | 'approved' | 'rejected'
  marked_by INTEGER REFERENCES users(id),
  UNIQUE(employee_id, att_date)
);

CREATE TABLE IF NOT EXISTS salary_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  salary_month TEXT NOT NULL, -- YYYY-MM
  basic_salary REAL NOT NULL DEFAULT 0,
  allowances REAL NOT NULL DEFAULT 0,
  bonus REAL NOT NULL DEFAULT 0,
  deductions REAL NOT NULL DEFAULT 0,
  advance_adjusted REAL NOT NULL DEFAULT 0,
  net_salary REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'partial' | 'paid'
  paid_date TEXT,
  payment_mode TEXT,
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(employee_id, salary_month)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id), -- null = broadcast to admins/all
  category TEXT NOT NULL, -- 'low_stock' | 'expiry' | 'purchase' | 'sale' | 'payment' | 'employee' | 'system'
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),
  username TEXT,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  details TEXT,
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  setting_key TEXT NOT NULL UNIQUE,
  setting_value TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;
