import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import MedicinesPage from './pages/MedicinesPage.jsx';
import InventoryPage from './pages/InventoryPage.jsx';
import PosPage from './pages/PosPage.jsx';
import SalesPage from './pages/SalesPage.jsx';
import PurchasesPage from './pages/PurchasesPage.jsx';
import PartiesPage from './pages/PartiesPage.jsx';
import FinancePage from './pages/FinancePage.jsx';
import HrPage from './pages/HrPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import SystemPage from './pages/SystemPage.jsx';
import { api } from './api.js';

function AppShell() {
  const { user, loading } = useAuth();
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) return;
    setActiveMenu('dashboard');
    api('/api/system/notifications')
      .then((res) => setUnreadCount((res.notifications || []).filter((n) => !n.is_read).length))
      .catch(() => {});
  }, [user?.id]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading MedCare Pharmacy...</div>;
  }
  if (!user) return <LoginPage />;

  const renderPage = () => {
    switch (activeMenu) {
      case 'dashboard': return <DashboardPage onNavigate={setActiveMenu} />;
      case 'medicines': return <MedicinesPage initialTab="medicines" />;
      case 'categories': return <MedicinesPage initialTab="categories" />;
      case 'manufacturers': return <MedicinesPage initialTab="manufacturers" />;
      case 'barcodes': return <MedicinesPage initialTab="barcodes" />;
      case 'stock': return <InventoryPage initialMode="stock" />;
      case 'expiry': return <InventoryPage initialMode="expiry" />;
      case 'pos': return <PosPage />;
      case 'my_sales': return <SalesPage initialTab="my_sales" />;
      case 'sales_returns': return <SalesPage initialTab="sales_returns" />;
      case 'purchases': return <PurchasesPage initialTab="purchases" />;
      case 'purchase_returns': return <PurchasesPage initialTab="purchase_returns" />;
      case 'suppliers': return <PartiesPage type="suppliers" />;
      case 'customers': return <PartiesPage type="customers" />;
      case 'payments': return <FinancePage initialTab="payments" />;
      case 'expenses': return <FinancePage initialTab="expenses" />;
      case 'gst': return <FinancePage initialTab="gst" />;
      case 'employees': return <HrPage initialTab="employees" />;
      case 'attendance': return <HrPage initialTab="attendance" />;
      case 'salary': return <HrPage initialTab="salary" />;
      case 'reports': return <ReportsPage />;
      case 'notifications': return <SystemPage mode="notifications" onUnreadChange={setUnreadCount} />;
      case 'audit_logs': return <SystemPage mode="audit_logs" />;
      case 'backup': return <SystemPage mode="backup" />;
      case 'settings': return <SystemPage mode="settings" />;
      case 'profile': return <SystemPage mode="profile" />;
      default: return <DashboardPage onNavigate={setActiveMenu} />;
    }
  };

  return (
    <Layout activeMenu={activeMenu} onSelectMenu={setActiveMenu} unreadCount={unreadCount}>
      {renderPage()}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
