import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function ReportsPage() {
  const { settings } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [data, setData] = useState(null);

  const load = () => {
    api(`/api/reports/summary?from=${from}&to=${to}`).then(setData);
  };

  useEffect(() => {
    load();
  }, [from, to]);

  const exportCsv = (rows, filename) => {
    if (!rows?.length) return;
    const cols = Object.keys(rows[0]);
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  if (!data) return <div className="p-8 text-center text-sm text-slate-500">Generating reports...</div>;

  return (
    <div className="space-y-6">
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600">Date Range:</span>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span>to</span>
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button onClick={() => exportCsv(data.stockValuation, 'stock_valuation.csv')} className="btn-secondary text-xs">
            <Download className="h-4 w-4" /> Export Stock CSV
          </button>
          <button onClick={() => window.print()} className="btn-primary text-xs">
            <Printer className="h-4 w-4" /> Print Report
          </button>
        </div>
      </div>

      {/* Profit & Loss Summary */}
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Revenue" value={`${cur}${data.profitLoss.revenue.toFixed(2)}`} />
        <Stat label="GST Collected" value={`${cur}${data.profitLoss.taxCollected.toFixed(2)}`} />
        <Stat label="COGS" value={`${cur}${data.profitLoss.cogs.toFixed(2)}`} />
        <Stat label="Gross Profit" value={`${cur}${data.profitLoss.grossProfit.toFixed(2)}`} />
        <Stat label="Expenses" value={`${cur}${data.profitLoss.expenses.toFixed(2)}`} />
        <Stat label="Net Profit" value={`${cur}${data.profitLoss.netProfit.toFixed(2)}`} highlight />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Fast Moving */}
        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800">Fast-Moving Medicines</h3>
            <button onClick={() => exportCsv(data.fastMoving, 'fast_moving.csv')} className="text-xs font-semibold text-teal-700 hover:underline">CSV</button>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="p-2">Medicine</th><th className="p-2 text-right">Qty Sold</th><th className="p-2 text-right">Revenue</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.fastMoving.map((m) => (
                <tr key={m.id}><td className="p-2 font-semibold">{m.name}</td><td className="p-2 text-right">{m.sold_qty}</td><td className="p-2 text-right">{cur}{Number(m.revenue).toFixed(2)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Dead / Non-Moving Stock */}
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-800">Non-Moving / Dead Stock (Selected Period)</h3>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="p-2">Code</th><th className="p-2">Medicine</th><th className="p-2 text-right">Sold</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.deadStock.map((m) => (
                <tr key={m.id}><td className="p-2 font-mono">{m.medicine_code}</td><td className="p-2 font-semibold">{m.name}</td><td className="p-2 text-right">0</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Employee Sales Report */}
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-800">Employee-Wise Sales</h3>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="p-2">Employee</th><th className="p-2">Role</th><th className="p-2 text-right">Bills</th><th className="p-2 text-right">Total Sales</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.employeeSales.map((e) => (
                <tr key={e.id}><td className="p-2 font-semibold">{e.full_name}</td><td className="p-2">{e.role_name}</td><td className="p-2 text-right">{e.bill_count}</td><td className="p-2 text-right font-bold">{cur}{Number(e.total_sales).toFixed(2)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Dues Report */}
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-800">Outstanding Dues (Customers & Suppliers)</h3>
          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div>
              <p className="mb-1.5 font-semibold text-slate-600">Customer Dues</p>
              {data.customerDues.map((c) => (
                <div key={c.id} className="flex justify-between py-1 border-b border-slate-100"><span>{c.name}</span><span className="font-bold text-rose-600">{cur}{Number(c.current_due).toFixed(2)}</span></div>
              ))}
            </div>
            <div>
              <p className="mb-1.5 font-semibold text-slate-600">Supplier Payables</p>
              {data.supplierDues.map((s) => (
                <div key={s.id} className="flex justify-between py-1 border-b border-slate-100"><span>{s.name}</span><span className="font-bold text-amber-700">{cur}{Number(s.current_balance).toFixed(2)}</span></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div className={`card p-3.5 ${highlight ? 'border-teal-500 bg-teal-50/60' : ''}`}>
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className={`mt-1 text-base font-bold ${highlight ? 'text-teal-800' : 'text-slate-900'}`}>{value}</p>
    </div>
  );
}
