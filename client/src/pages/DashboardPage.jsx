import React, { useEffect, useState } from 'react';
import {
  Chart as ChartJS, ArcElement, BarElement, CategoryScale, Legend, LinearScale, LineElement, PointElement, Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { AlertTriangle, BadgeIndianRupee, PackageX, Pill, ShoppingBag, ShoppingCart, TrendingUp, Users } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, ArcElement, Tooltip, Legend);

export default function DashboardPage({ onNavigate }) {
  const { user, settings, hasPerm, isAdminPanel } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const cur = settings.currency_symbol || '₹';

  useEffect(() => {
    api('/api/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">{error}</div>;
  if (!data) return <div className="p-8 text-center text-sm text-slate-500">Loading dashboard analytics...</div>;

  const { counts, sales, purchases, financials, alerts, recentSales, recentPurchases, charts, myAttendanceToday } = data;

  const salesChartData = {
    labels: charts.dailySeries.map((d) => d.date),
    datasets: [
      {
        label: 'Sales',
        data: charts.dailySeries.map((d) => d.sales),
        backgroundColor: 'rgba(13, 148, 136, 0.85)',
        borderRadius: 6,
      },
      {
        label: 'Purchases',
        data: charts.dailySeries.map((d) => d.purchases),
        backgroundColor: 'rgba(59, 130, 246, 0.75)',
        borderRadius: 6,
      },
      ...(financials?.estimatedProfit !== undefined
        ? [{
            label: 'Est. Profit',
            data: charts.dailySeries.map((d) => d.profit || 0),
            backgroundColor: 'rgba(16, 185, 129, 0.75)',
            borderRadius: 6,
          }]
        : []),
    ],
  };

  const payDoughnutData = {
    labels: charts.paymentMethods.map((p) => p.payment_mode.toUpperCase()),
    datasets: [
      {
        data: charts.paymentMethods.map((p) => p.total),
        backgroundColor: ['#0d9488', '#3b82f6', '#8b5cf6', '#f59e0b'],
      },
    ],
  };

  return (
    <div className="space-y-6">
      {/* Welcome & Quick Actions */}
      <div className="card flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-teal-700 to-teal-900 p-5 text-white">
        <div>
          <h2 className="text-lg font-bold">Welcome back, {user.full_name}</h2>
          <p className="text-xs text-teal-100">
            {isAdminPanel
              ? `${counts.medicines} active medicines • ${counts.suppliers} suppliers • ${counts.customers} customers • ${counts.employees} employees`
              : `Role: ${user.role_name} • Attendance Today: ${myAttendanceToday ? `${myAttendanceToday.status.toUpperCase()} (In: ${myAttendanceToday.check_in || '—'})` : 'Not marked yet'}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasPerm('pos', 'add') && (
            <button onClick={() => onNavigate('pos')} className="rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-50">
              + New POS Bill
            </button>
          )}
          {hasPerm('purchases', 'add') && (
            <button onClick={() => onNavigate('purchases')} className="rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white border border-teal-400 hover:bg-teal-500">
              + Add Purchase
            </button>
          )}
          {hasPerm('medicines', 'add') && (
            <button onClick={() => onNavigate('medicines')} className="rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white border border-teal-400 hover:bg-teal-500">
              + Add Medicine
            </button>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title={isAdminPanel ? "Today's Sales" : 'My Sales Today'}
          value={`${cur}${Number(isAdminPanel ? sales.today.total : sales.myToday.total).toFixed(2)}`}
          sub={`${isAdminPanel ? sales.today.bills : sales.myToday.bills} bills generated`}
          icon={ShoppingCart}
          tone="teal"
        />
        <KpiCard
          title="Monthly Sales"
          value={`${cur}${Number(sales.month.total).toFixed(2)}`}
          sub={`${sales.month.bills} invoices this month`}
          icon={TrendingUp}
          tone="blue"
        />
        {financials?.estimatedProfit !== undefined ? (
          <KpiCard
            title="Est. Monthly Profit"
            value={`${cur}${Number(financials.estimatedProfit).toFixed(2)}`}
            sub={`Expenses: ${cur}${Number(financials.monthExpenses).toFixed(2)}`}
            icon={BadgeIndianRupee}
            tone="emerald"
          />
        ) : (
          <KpiCard
            title="Collection Today"
            value={`${cur}${Number(sales.myToday.collected).toFixed(2)}`}
            sub={`Customer dues: ${cur}${Number(financials.customerDues).toFixed(2)}`}
            icon={BadgeIndianRupee}
            tone="emerald"
          />
        )}
        <KpiCard
          title="Stock & Expiry Alerts"
          value={`${alerts.lowStockCount + alerts.outOfStockCount} Low / ${alerts.expiredCount} Exp`}
          sub={`${alerts.nearExpiryCount} batches near expiry (≤90d)`}
          icon={AlertTriangle}
          tone="amber"
          onClick={() => onNavigate('expiry')}
        />
      </div>

      {/* Secondary Admin/Operational Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MiniStat icon={Pill} label="Total Medicines" value={counts.medicines} onClick={() => onNavigate('medicines')} />
        <MiniStat icon={PackageX} label="Out of Stock" value={alerts.outOfStockCount} onClick={() => onNavigate('stock')} />
        <MiniStat icon={Users} label="Customer Dues" value={`${cur}${Number(financials.customerDues).toFixed(2)}`} onClick={() => onNavigate('customers')} />
        {financials?.supplierDues !== undefined ? (
          <MiniStat icon={ShoppingBag} label="Supplier Dues" value={`${cur}${Number(financials.supplierDues).toFixed(2)}`} onClick={() => onNavigate('suppliers')} />
        ) : (
          <MiniStat icon={ShoppingBag} label="Today's Purchases" value={`${cur}${Number(purchases.today.total).toFixed(2)}`} />
        )}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <h3 className="mb-4 text-sm font-bold text-slate-800">7-Day Sales & Purchase Trend</h3>
          <div className="h-64">
            <Bar data={salesChartData} options={{ responsive: true, maintainAspectRatio: false }} />
          </div>
        </div>
        <div className="card p-5">
          <h3 className="mb-4 text-sm font-bold text-slate-800">Payment Methods</h3>
          <div className="h-64 flex items-center justify-center">
            {charts.paymentMethods.length > 0 ? (
              <Doughnut data={payDoughnutData} options={{ responsive: true, maintainAspectRatio: false }} />
            ) : (
              <p className="text-xs text-slate-400">No payment transactions yet</p>
            )}
          </div>
        </div>
      </div>

      {/* Recent Sales & Purchases */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">Recent Sales</h3>
            {hasPerm('pos', 'view') && (
              <button onClick={() => onNavigate('pos')} className="text-xs font-semibold text-teal-700 hover:underline">Open POS</button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Invoice</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{s.invoice_no}</td>
                    <td className="px-4 py-2.5 text-slate-600">{s.customer_name}</td>
                    <td className="px-4 py-2.5 uppercase text-slate-500">{s.payment_mode}</td>
                    <td className="px-4 py-2.5 text-right font-semibold">{cur}{Number(s.grand_total).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {recentPurchases.length > 0 && (
          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Recent Purchases</h3>
              <button onClick={() => onNavigate('purchases')} className="text-xs font-semibold text-teal-700 hover:underline">View All</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">PO / Invoice</th>
                    <th className="px-4 py-2.5">Supplier</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentPurchases.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{p.purchase_invoice_no}</td>
                      <td className="px-4 py-2.5 text-slate-600">{p.supplier_name}</td>
                      <td className="px-4 py-2.5 capitalize">{p.status}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{cur}{Number(p.total_amount).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({ title, value, sub, icon: Icon, tone, onClick }) {
  const tones = {
    teal: 'bg-teal-50 text-teal-700',
    blue: 'bg-blue-50 text-blue-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
  };
  return (
    <div onClick={onClick} className={`card p-4 ${onClick ? 'cursor-pointer hover:border-teal-400 transition' : ''}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500">{title}</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{value}</p>
          <p className="mt-1 text-[11px] text-slate-500">{sub}</p>
        </div>
        <div className={`rounded-lg p-2.5 ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function MiniStat({ icon: Icon, label, value, onClick }) {
  return (
    <div onClick={onClick} className={`card flex items-center gap-3 p-3.5 ${onClick ? 'cursor-pointer hover:border-teal-400 transition' : ''}`}>
      <div className="rounded-lg bg-slate-100 p-2 text-slate-600">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className="text-sm font-bold text-slate-900">{value}</p>
      </div>
    </div>
  );
}
