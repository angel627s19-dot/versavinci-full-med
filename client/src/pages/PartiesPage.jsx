import React, { useEffect, useState } from 'react';
import { BadgeIndianRupee, BookOpen, Plus, Search } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/Modal.jsx';

export default function PartiesPage({ type = 'customers' }) {
  const { hasPerm, settings } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [addModal, setAddModal] = useState(false);
  const [ledgerModal, setLedgerModal] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [form, setForm] = useState({ name: '', contact_person: '', mobile: '', email: '', address: '', gst_number: '', opening_balance: 0 });
  const [payForm, setPayForm] = useState({ amount: '', payment_mode: 'cash', transaction_ref: '', notes: '' });
  const [msg, setMsg] = useState('');

  const isSup = type === 'suppliers';
  const permKey = isSup ? 'suppliers' : 'customers';

  const load = async () => {
    const res = await api(`/api/parties/${type}?q=${encodeURIComponent(q)}`);
    setRows(res[type] || []);
  };

  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, [type, q]);

  const saveParty = async (e) => {
    e.preventDefault();
    await api(`/api/parties/${type}`, { method: 'POST', body: form });
    setAddModal(false);
    setForm({ name: '', contact_person: '', mobile: '', email: '', address: '', gst_number: '', opening_balance: 0 });
    setMsg(`${isSup ? 'Supplier' : 'Customer'} added`);
    load();
  };

  const viewLedger = async (id) => {
    const res = await api(`/api/parties/${type}/${id}/ledger`);
    setLedgerModal(res);
  };

  const recordPayment = async (e) => {
    e.preventDefault();
    await api('/api/finance/payments', {
      method: 'POST',
      body: {
        party_type: isSup ? 'supplier' : 'customer',
        party_id: payModal.id,
        amount: Number(payForm.amount),
        payment_mode: payForm.payment_mode,
        transaction_ref: payForm.transaction_ref,
        notes: payForm.notes,
      },
    });
    setPayModal(null);
    setPayForm({ amount: '', payment_mode: 'cash', transaction_ref: '', notes: '' });
    setMsg('Payment recorded');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder={`Search ${type}...`} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            {msg && <span className="rounded bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{msg}</span>}
            {hasPerm(permKey, 'add') && (
              <button onClick={() => setAddModal(true)} className="btn-primary text-xs">
                <Plus className="h-4 w-4" /> Add {isSup ? 'Supplier' : 'Customer'}
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Mobile / Email</th>
                <th className="px-4 py-3">{isSup ? 'GSTIN' : 'Total Purchase'}</th>
                <th className="px-4 py-3 text-right">{isSup ? 'Pending Payable' : 'Pending Due'}</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const bal = isSup ? r.current_balance : r.current_due;
                return (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-[11px] text-slate-400">{r.address || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.mobile || '—'} • {r.email || '—'}</td>
                    <td className="px-4 py-3 font-mono">{isSup ? (r.gst_number || '—') : `${cur}${Number(r.total_purchase || 0).toFixed(2)}`}</td>
                    <td className="px-4 py-3 text-right font-bold text-rose-600">{cur}{Number(bal || 0).toFixed(2)}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button onClick={() => viewLedger(r.id)} className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline">
                        <BookOpen className="h-3.5 w-3.5" /> Ledger
                      </button>
                      {hasPerm('payments', 'add') && !(isSup && !hasPerm('suppliers', 'edit')) && (
                        <button
                          onClick={() => { setPayModal(r); setPayForm({ amount: String(bal || ''), payment_mode: 'cash', transaction_ref: '', notes: '' }); }}
                          className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline"
                        >
                          <BadgeIndianRupee className="h-3.5 w-3.5" /> {isSup ? 'Pay' : 'Collect'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Modal */}
      <Modal open={addModal} onClose={() => setAddModal(false)} title={`Add ${isSup ? 'Supplier' : 'Customer'}`}>
        <form onSubmit={saveParty} className="grid gap-3 sm:grid-cols-2 text-xs">
          <input className="input sm:col-span-2" placeholder="Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          {isSup && <input className="input" placeholder="Contact person" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />}
          <input className="input" placeholder="Mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
          <input className="input" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          {isSup && <input className="input" placeholder="GSTIN" value={form.gst_number} onChange={(e) => setForm({ ...form, gst_number: e.target.value })} />}
          <input type="number" step="0.01" className="input" placeholder="Opening Balance" value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: e.target.value })} />
          <input className="input sm:col-span-2" placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">Save</button>
          </div>
        </form>
      </Modal>

      {/* Ledger Modal */}
      <Modal open={Boolean(ledgerModal)} onClose={() => setLedgerModal(null)} title={`Ledger — ${ledgerModal?.[isSup ? 'supplier' : 'customer']?.name || ''}`}>
        {ledgerModal && (
          <div className="space-y-4 text-xs">
            <div>
              <h4 className="font-bold mb-1.5">{isSup ? 'Purchase History' : 'Sales Invoices'}</h4>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {(ledgerModal.purchases || ledgerModal.sales || []).map((doc) => (
                  <div key={doc.id} className="flex justify-between rounded border border-slate-100 px-3 py-1.5">
                    <span><b>{doc.purchase_invoice_no || doc.invoice_no}</b> ({doc.purchase_date || doc.sale_date})</span>
                    <span>Total: {cur}{Number(doc.total_amount || doc.grand_total).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-bold mb-1.5">Payments</h4>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {ledgerModal.payments.map((p) => (
                  <div key={p.id} className="flex justify-between rounded border border-slate-100 px-3 py-1.5">
                    <span><b>{p.receipt_no}</b> ({p.payment_date}) • {p.payment_mode.toUpperCase()}</span>
                    <span className="font-semibold text-emerald-700">{cur}{Number(p.amount).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment Modal */}
      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title={`${isSup ? 'Supplier Payment' : 'Collect Customer Due'} — ${payModal?.name || ''}`}>
        <form onSubmit={recordPayment} className="space-y-3 text-xs">
          <input type="number" step="0.01" min="1" className="input" placeholder="Amount *" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required />
          <select className="input" value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}>
            <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank">Bank Transfer</option>
          </select>
          <input className="input" placeholder="Transaction Reference" value={payForm.transaction_ref} onChange={(e) => setPayForm({ ...payForm, transaction_ref: e.target.value })} />
          <input className="input" placeholder="Notes" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayModal(null)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">Confirm Payment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
