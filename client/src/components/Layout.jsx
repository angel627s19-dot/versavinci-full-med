import React, { useState } from 'react';
import {
  Activity, AlertTriangle, Archive, BadgeIndianRupee, Barcode, Bell, Building2,
  CalendarCheck, ClipboardList, CreditCard, Database, FileBarChart2, FileSpreadsheet,
  History, LayoutDashboard, LogOut, Menu, Package, Percent, Pill, Receipt, RotateCcw,
  Settings, ShieldCheck, ShoppingBag, ShoppingCart, Truck, User, UserCheck, Users, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

// Section 3 (25 Admin items) & Section 4/17 (14 Employee items)
const ADMIN_MENUS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard' },
  { id: 'medicines', label: 'Medicine Management', icon: Pill, perm: 'medicines' },
  { id: 'categories', label: 'Category Management', icon: Archive, perm: 'categories' },
  { id: 'manufacturers', label: 'Manufacturer Management', icon: Building2, perm: 'manufacturers' },
  { id: 'suppliers', label: 'Supplier Management', icon: Truck, perm: 'suppliers' },
  { id: 'purchases', label: 'Purchase Management', icon: ShoppingBag, perm: 'purchases' },
  { id: 'stock', label: 'Stock & Inventory', icon: Package, perm: 'stock' },
  { id: 'pos', label: 'POS Billing & Sales', icon: ShoppingCart, perm: 'pos' },
  { id: 'customers', label: 'Customer Management', icon: Users, perm: 'customers' },
  { id: 'sales_returns', label: 'Sales Return', icon: RotateCcw, perm: 'sales_returns' },
  { id: 'purchase_returns', label: 'Purchase Return', icon: RotateCcw, perm: 'purchase_returns' },
  { id: 'expiry', label: 'Expiry Management', icon: AlertTriangle, perm: 'expiry' },
  { id: 'payments', label: 'Payment Management', icon: CreditCard, perm: 'payments' },
  { id: 'expenses', label: 'Expense Management', icon: Receipt, perm: 'expenses' },
  { id: 'employees', label: 'Employee Management', icon: UserCheck, perm: 'employees' },
  { id: 'attendance', label: 'Attendance Management', icon: CalendarCheck, perm: 'attendance' },
  { id: 'salary', label: 'Salary Management', icon: BadgeIndianRupee, perm: 'salary' },
  { id: 'barcodes', label: 'Barcode Management', icon: Barcode, perm: 'barcodes' },
  { id: 'gst', label: 'GST & Tax Management', icon: Percent, perm: 'gst' },
  { id: 'reports', label: 'Reports & Analytics', icon: FileBarChart2, perm: 'reports' },
  { id: 'notifications', label: 'Notifications', icon: Bell, perm: 'notifications' },
  { id: 'audit_logs', label: 'Audit Logs', icon: History, perm: 'audit_logs' },
  { id: 'backup', label: 'Backup & Restore', icon: Database, perm: 'backup' },
  { id: 'settings', label: 'Settings', icon: Settings, perm: 'settings' },
  { id: 'profile', label: 'My Profile', icon: User, perm: null },
];

const EMPLOYEE_MENUS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard' },
  { id: 'medicines', label: 'Medicine Management', icon: Pill, perm: 'medicines' },
  { id: 'stock', label: 'Stock & Inventory', icon: Package, perm: 'stock' },
  { id: 'pos', label: 'POS Billing & Sales', icon: ShoppingCart, perm: 'pos' },
  { id: 'customers', label: 'Customer Management', icon: Users, perm: 'customers' },
  { id: 'purchases', label: 'Purchase Management', icon: ShoppingBag, perm: 'purchases' },
  { id: 'suppliers', label: 'Supplier Management', icon: Truck, perm: 'suppliers' },
  { id: 'sales_returns', label: 'Sales Return', icon: RotateCcw, perm: 'sales_returns' },
  { id: 'expiry', label: 'Expiry Management', icon: AlertTriangle, perm: 'expiry' },
  { id: 'payments', label: 'Payment Management', icon: CreditCard, perm: 'payments' },
  { id: 'my_sales', label: 'My Sales', icon: FileSpreadsheet, perm: 'pos' },
  { id: 'attendance', label: 'My Attendance', icon: CalendarCheck, perm: 'attendance' },
  { id: 'notifications', label: 'Notifications', icon: Bell, perm: 'notifications' },
  { id: 'profile', label: 'My Profile', icon: User, perm: null },
];

export default function Layout({ activeMenu, onSelectMenu, unreadCount = 0, children }) {
  const { user, settings, logout, hasPerm, isAdminPanel } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const rawMenus = isAdminPanel ? ADMIN_MENUS : EMPLOYEE_MENUS;
  const visibleMenus = rawMenus.filter((m) => !m.perm || hasPerm(m.perm, 'view'));

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white">
              <Activity className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{settings.store_name || 'MedCare Pharmacy'}</p>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300">
                <ShieldCheck className="h-3 w-3" />
                {isAdminPanel ? 'Admin Panel' : 'Employee Panel'}
              </span>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="rounded p-1 text-slate-400 hover:text-white lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
          {visibleMenus.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectMenu(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  active ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <div className="mb-2 flex items-center gap-2.5 px-1">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-xs font-bold text-white">
              {user?.full_name?.[0] || 'U'}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user?.full_name}</p>
              <p className="truncate text-[11px] text-slate-400">{user?.role_name}</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-rose-600/90 hover:border-rose-600 hover:text-white transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                {visibleMenus.find((m) => m.id === activeMenu)?.label || 'Medical Store'}
              </h1>
              <p className="text-xs text-slate-500">
                {isAdminPanel ? 'Full Store Control' : `Role: ${user?.role_name}`} • GSTIN: {settings.store_gstin || '—'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasPerm('pos', 'add') && activeMenu !== 'pos' && (
              <button onClick={() => onSelectMenu('pos')} className="btn-primary text-xs">
                <ShoppingCart className="h-4 w-4" />
                Open POS Billing
              </button>
            )}
            <button
              onClick={() => onSelectMenu('notifications')}
              className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
