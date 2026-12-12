import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function FinancePage({ initialTab = 'payments' }) {
  const { hasPerm, settings } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [tab, setTab] = useState(initialTab);
  const [payments, setPayments] = useState([]);
  const [dailyCash, setDailyCash] = useState({});
  const [expenses, setExpenses] = useState([]);
  const [gstData, setGstData] = useState(null);
  const [expForm, setExpForm] = useState({ category: 'Rent', expense_date: new Date().toISOString().slice(0, 10), amount: '', payment_mode: 'cash', payee: '', description: '' });
  const [receiptFile, setReceiptFile] = useState(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = async () => {
    const [payRes, expRes, gstRes] = await Promise.all([
      hasPerm('payments', 'view') ? api('/api/finance/payments') : Promise.resolve({ payments: [], dailyCash: {} }),
      hasPerm('expenses', 'view') ? api('/api/finance/expenses') : Promise.resolve({ expenses: [] }),
      hasPerm('gst', 'view') ? api('/api/finance/gst/summary') : Promise.resolve(null),
    ]);
    setPayments(payRes.payments || []);
    setDailyCash(payRes.dailyCash || {});
    setExpenses(expRes.expenses || []);
    setGstData(gstRes);
  };

  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, []);

  const addExpense = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(expForm).forEach(([k, v]) => fd.append(k, v));
    if (receiptFile) fd.append('receipt', receiptFile);
    await api('/api/finance/expenses', { method: 'POST', body: fd });
    setExpForm({ category: 'Rent', expense_date: new Date().toISOString().slice(0, 10), amount: '', payment_mode: 'cash', payee: '', description: '' });
    setReceiptFile(null);
    setMsg('Expense recorded');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {hasPerm('payments', 'view') && (
            <button onClick={() => setTab('payments')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'payments' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Payments & Daily Cash Closing
            </button>
          )}
          {hasPerm('expenses', 'view') && (
            <button onClick={() => setTab('expenses')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'expenses' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Expense Management
            </button>
          )}
          {hasPerm('gst', 'view') && (
            <button onClick={() => setTab('gst')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'gst' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              GST & Tax Summary
            </button>
          )}
        </div>
        {msg && <span className="rounded bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{msg}</span>}
      </div>

      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="card p-4"><p className="text-xs text-slate-500">Today Cash In</p><p className="mt-1 text-lg font-bold text-emerald-700">{cur}{Number(dailyCash.cash_in || 0).toFixed(2)}</p></div>
            <div className="card p-4"><p className="text-xs text-slate-500">Today Cash Out</p><p className="mt-1 text-lg font-bold text-rose-600">{cur}{Number(dailyCash.cash_out || 0).toFixed(2)}</p></div>
            <div className="card p-4"><p className="text-xs text-slate-500">Net Cash Closing</p><p className="mt-1 text-lg font-bold text-slate-900">{cur}{Number((dailyCash.cash_in || 0) - (dailyCash.cash_out || 0)).toFixed(2)}</p></div>
            <div className="card p-4"><p className="text-xs text-slate-500">UPI / Card / Bank In</p><p className="mt-1 text-lg font-bold text-teal-700">{cur}{Number((dailyCash.upi_in || 0) + (dailyCash.card_in || 0) + (dailyCash.bank_in || 0)).toFixed(2)}</p></div>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Receipt No</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Party</th>
                  <th className="px-4 py-3">Direction</th>
                  <th className="px-4 py-3">Mode / Ref</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold">{p.receipt_no}</td>
                    <td className="px-4 py-3">{p.payment_date}</td>
                    <td className="px-4 py-3">{p.party_name} <span className="text-slate-400">({p.party_type})</span></td>
                    <td className="px-4 py-3 uppercase">{p.payment_direction} {p.is_reversal ? '(Reversal)' : ''}</td>
                    <td className="px-4 py-3 uppercase">{p.payment_mode} {p.transaction_ref ? `• ${p.transaction_ref}` : ''}</td>
                    <td className={`px-4 py-3 text-right font-bold ${p.payment_direction === 'in' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {p.payment_direction === 'in' ? '+' : '-'}{cur}{Number(p.amount).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {hasPerm('expenses', 'add') && (
            <form onSubmit={addExpense} className="card p-5 space-y-3 h-fit text-xs">
              <h3 className="text-sm font-bold text-slate-800">Record Store Expense</h3>
              <select className="input" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}>
                {['Rent', 'Electricity', 'Salary', 'Transport', 'Maintenance', 'Other'].map((c) => <option key={c}>{c}</option>)}
              </select>
              <input type="date" className="input" value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} required />
              <input type="number" step="0.01" className="input" placeholder="Amount *" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} required />
              <select className="input" value={expForm.payment_mode} onChange={(e) => setExpForm({ ...expForm, payment_mode: e.target.value })}>
                <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank</option>
              </select>
              <input className="input" placeholder="Vendor / Payee" value={expForm.payee} onChange={(e) => setExpForm({ ...expForm, payee: e.target.value })} />
              <input className="input" placeholder="Description" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
              <input type="file" className="text-[11px]" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} />
              <button className="btn-primary w-full text-xs"><Plus className="h-4 w-4" /> Add Expense</button>
            </form>
          )}
          <div className="card overflow-x-auto lg:col-span-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Payee / Description</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="px-4 py-3">{ex.expense_date}</td>
                    <td className="px-4 py-3 font-semibold">{ex.category}</td>
                    <td className="px-4 py-3">{ex.payee} — {ex.description}</td>
                    <td className="px-4 py-3 uppercase">{ex.payment_mode}</td>
                    <td className="px-4 py-3 text-right font-bold text-rose-700">{cur}{Number(ex.amount).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'gst' && gstData && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-800">GST Sales Tax Summary (HSN & Slab)</h3>
            <p className="text-xs text-slate-500">Store GSTIN: <b>{gstData.gstin}</b> • Mode: <b>{gstData.gstMode}</b></p>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr><th className="p-2">HSN</th><th className="p-2">Rate</th><th className="p-2 text-right">Taxable</th><th className="p-2 text-right">CGST</th><th className="p-2 text-right">SGST</th><th className="p-2 text-right">Total Tax</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gstData.salesTax.map((r, i) => (
                  <tr key={i}>
                    <td className="p-2 font-mono">{r.hsn_code}</td>
                    <td className="p-2">{r.gst_rate}%</td>
                    <td className="p-2 text-right">{cur}{Number(r.taxable_value).toFixed(2)}</td>
                    <td className="p-2 text-right">{cur}{Number(r.cgst).toFixed(2)}</td>
                    <td className="p-2 text-right">{cur}{Number(r.sgst).toFixed(2)}</td>
                    <td className="p-2 text-right font-bold">{cur}{Number(r.total_tax).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Input GST (Purchases)</h3>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr><th className="p-2">GST Rate</th><th className="p-2 text-right">Taxable Value</th><th className="p-2 text-right">Input Tax Credit</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gstData.purchaseTax.map((r, i) => (
                  <tr key={i}>
                    <td className="p-2">{r.gst_rate}%</td>
                    <td className="p-2 text-right">{cur}{Number(r.taxable_value).toFixed(2)}</td>
                    <td className="p-2 text-right font-bold text-teal-700">{cur}{Number(r.input_tax).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
