import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Lock, Package, Plus, Search, Unlock } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/Modal.jsx';

export default function InventoryPage({ initialMode = 'stock' }) {
  const { hasPerm, settings } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [filter, setFilter] = useState(initialMode === 'expiry' ? 'near_expiry' : 'all');
  const [days, setDays] = useState(90);
  const [q, setQ] = useState('');
  const [data, setData] = useState({ batches: [], valuation: {}, lowStockMedicines: [] });
  const [history, setHistory] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [branches, setBranches] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [adjModal, setAdjModal] = useState(false);
  const [transferModal, setTransferModal] = useState(null);
  const [msg, setMsg] = useState('');

  const [adjForm, setAdjForm] = useState({
    medicine_id: '', batch_number: '', expiry_date: '', txn_type: 'adjustment_in', quantity: 10, notes: '',
  });
  const [transferForm, setTransferForm] = useState({ target_branch_id: 2, quantity: 1, notes: '' });

  useEffect(() => {
    setFilter(initialMode === 'expiry' ? 'near_expiry' : 'all');
  }, [initialMode]);

  const load = async () => {
    const [invRes, histRes, medRes, setRes] = await Promise.all([
      api(`/api/inventory/batches?q=${encodeURIComponent(q)}&filter=${filter}&days=${days}`),
      api('/api/inventory/history'),
      api('/api/catalog/medicines'),
      api('/api/system/settings'),
    ]);
    setData(invRes);
    setHistory(histRes.transactions || []);
    setMedicines(medRes.medicines || []);
    setBranches(setRes.branches || []);
  };

  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, [q, filter, days]);

  const toggleBlock = async (id) => {
    await api(`/api/inventory/batches/${id}/toggle-block`, { method: 'POST' });
    load();
  };

  const removeExpired = async (batch) => {
    await api('/api/inventory/adjust', {
      method: 'POST',
      body: { batch_id: batch.id, txn_type: 'expired_remove', quantity: batch.quantity, notes: 'Expired stock removed' },
    });
    setMsg(`Removed expired stock for ${batch.batch_number}`);
    load();
  };

  const submitAdjustment = async (e) => {
    e.preventDefault();
    try {
      await api('/api/inventory/adjust', { method: 'POST', body: adjForm });
      setAdjModal(false);
      setMsg('Stock adjusted successfully');
      load();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const submitTransfer = async (e) => {
    e.preventDefault();
    try {
      await api('/api/inventory/transfer', {
        method: 'POST',
        body: { source_batch_id: transferModal.id, ...transferForm },
      });
      setTransferModal(null);
      setMsg('Branch stock transfer completed');
      load();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* Valuation & Alert summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs text-slate-500">Stock Valuation (Cost)</p>
          <p className="mt-1 text-lg font-bold text-slate-900">{cur}{Number(data.valuation.purchase_value || 0).toFixed(2)}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Stock Valuation (Retail)</p>
          <p className="mt-1 text-lg font-bold text-teal-700">{cur}{Number(data.valuation.retail_value || 0).toFixed(2)}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Expired Stock Value</p>
          <p className="mt-1 text-lg font-bold text-rose-600">{cur}{Number(data.valuation.expired_value || 0).toFixed(2)}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-slate-500">Low / Out-of-Stock Medicines</p>
          <p className="mt-1 text-lg font-bold text-amber-600">{data.lowStockMedicines.length}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'All Batches' },
              { id: 'sellable', label: 'Sellable' },
              { id: 'near_expiry', label: 'Near Expiry' },
              { id: 'expired', label: 'Expired' },
              { id: 'damaged', label: 'Damaged' },
              { id: 'out_of_stock', label: 'Out of Stock' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => { setShowHistory(false); setFilter(f.id); }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  !showHistory && filter === f.id ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
            {filter === 'near_expiry' && (
              <select className="input w-auto py-1 text-xs" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={30}>Within 30 days</option>
                <option value={60}>Within 60 days</option>
                <option value={90}>Within 90 days</option>
              </select>
            )}
            <button
              onClick={() => setShowHistory(!showHistory)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${showHistory ? 'bg-slate-900 text-white' : 'border border-slate-200 text-slate-600'}`}
            >
              Stock History
            </button>
          </div>

          <div className="flex gap-2">
            {hasPerm('stock', 'add') && (
              <button onClick={() => setAdjModal(true)} className="btn-primary text-xs">
                <Plus className="h-4 w-4" /> Stock In / Adjust
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Search medicine, code, barcode or batch..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {msg && <span className="rounded bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{msg}</span>}
        </div>

        {!showHistory ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Medicine</th>
                  <th className="px-3 py-2.5">Batch</th>
                  <th className="px-3 py-2.5">Branch</th>
                  <th className="px-3 py-2.5">Expiry</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Damaged</th>
                  <th className="px-3 py-2.5 text-right">MRP</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.batches.map((b) => {
                  const isExp = b.expiry_date < today;
                  return (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{b.medicine_name}</div>
                        <div className="text-[11px] text-slate-400">{b.medicine_code} • Rack {b.rack_location || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold">{b.batch_number}</td>
                      <td className="px-3 py-2.5 text-slate-600">{b.branch_name || 'Main'}</td>
                      <td className="px-3 py-2.5">{b.expiry_date}</td>
                      <td className="px-3 py-2.5 text-right font-bold">{b.quantity}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{b.damaged_quantity}</td>
                      <td className="px-3 py-2.5 text-right">{cur}{Number(b.mrp).toFixed(2)}</td>
                      <td className="px-3 py-2.5">
                        {isExp ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                            <AlertTriangle className="h-3 w-3" /> Expired
                          </span>
                        ) : b.is_blocked ? (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">Blocked</span>
                        ) : b.quantity === 0 ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Out</span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Sellable</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-1">
                        {hasPerm('expiry', 'edit') && (
                          <button onClick={() => toggleBlock(b.id)} className="rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100" title="Block/Unblock from POS">
                            {b.is_blocked ? <Unlock className="inline h-3.5 w-3.5" /> : <Lock className="inline h-3.5 w-3.5" />}
                          </button>
                        )}
                        {isExp && b.quantity > 0 && hasPerm('expiry', 'delete') && (
                          <button onClick={() => removeExpired(b)} className="rounded bg-rose-600 px-2 py-1 text-[11px] text-white hover:bg-rose-700">
                            Remove
                          </button>
                        )}
                        {!isExp && b.quantity > 0 && branches.length > 1 && hasPerm('stock', 'edit') && (
                          <button onClick={() => setTransferModal(b)} className="rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100" title="Branch Transfer">
                            <ArrowLeftRight className="inline h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Medicine / Batch</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5 text-right">Change</th>
                  <th className="px-3 py-2.5 text-right">Balance</th>
                  <th className="px-3 py-2.5">User & Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-3 py-2 text-slate-500">{h.created_at}</td>
                    <td className="px-3 py-2 font-semibold">{h.medicine_name} <span className="font-mono text-slate-400">({h.batch_number})</span></td>
                    <td className="px-3 py-2 uppercase text-slate-600">{h.txn_type}</td>
                    <td className={`px-3 py-2 text-right font-bold ${h.quantity_change >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {h.quantity_change >= 0 ? `+${h.quantity_change}` : h.quantity_change}
                    </td>
                    <td className="px-3 py-2 text-right">{h.balance_after}</td>
                    <td className="px-3 py-2 text-slate-600">{h.user_name} — {h.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Stock Adjustment Modal */}
      <Modal open={adjModal} onClose={() => setAdjModal(false)} title="Stock In / Adjustment / Damaged Entry">
        <form onSubmit={submitAdjustment} className="space-y-3 text-xs">
          <div>
            <label className="font-medium text-slate-700">Medicine</label>
            <select className="input mt-1" value={adjForm.medicine_id} onChange={(e) => setAdjForm({ ...adjForm, medicine_id: e.target.value })} required>
              <option value="">Select medicine...</option>
              {medicines.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.medicine_code})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium text-slate-700">Batch Number</label>
              <input className="input mt-1" value={adjForm.batch_number} onChange={(e) => setAdjForm({ ...adjForm, batch_number: e.target.value })} required />
            </div>
            <div>
              <label className="font-medium text-slate-700">Expiry Date</label>
              <input type="date" className="input mt-1" value={adjForm.expiry_date} onChange={(e) => setAdjForm({ ...adjForm, expiry_date: e.target.value })} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium text-slate-700">Adjustment Type</label>
              <select className="input mt-1" value={adjForm.txn_type} onChange={(e) => setAdjForm({ ...adjForm, txn_type: e.target.value })}>
                <option value="stock_in">Stock In (+)</option>
                <option value="adjustment_in">Audit Adjustment (+)</option>
                <option value="stock_out">Stock Out (-)</option>
                <option value="adjustment_out">Audit Adjustment (-)</option>
                <option value="damaged">Damaged Stock (-)</option>
                <option value="expired_remove">Remove Expired (-)</option>
              </select>
            </div>
            <div>
              <label className="font-medium text-slate-700">Quantity</label>
              <input type="number" min="1" className="input mt-1" value={adjForm.quantity} onChange={(e) => setAdjForm({ ...adjForm, quantity: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className="font-medium text-slate-700">Reason / Notes</label>
            <input className="input mt-1" value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} placeholder="Physical count / damaged strip..." />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">Apply Stock Entry</button>
          </div>
        </form>
      </Modal>

      {/* Branch Transfer Modal */}
      <Modal open={Boolean(transferModal)} onClose={() => setTransferModal(null)} title={`Transfer Batch ${transferModal?.batch_number || ''}`}>
        {transferModal && (
          <form onSubmit={submitTransfer} className="space-y-3 text-xs">
            <p className="text-slate-600">Medicine: <b>{transferModal.medicine_name}</b> (Available: {transferModal.quantity})</p>
            <div>
              <label className="font-medium text-slate-700">Target Branch</label>
              <select className="input mt-1" value={transferForm.target_branch_id} onChange={(e) => setTransferForm({ ...transferForm, target_branch_id: e.target.value })}>
                {branches.filter((br) => br.id !== transferModal.branch_id).map((br) => (
                  <option key={br.id} value={br.id}>{br.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-medium text-slate-700">Quantity</label>
              <input type="number" min="1" max={transferModal.quantity} className="input mt-1" value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })} required />
            </div>
            <div>
              <label className="font-medium text-slate-700">Notes</label>
              <input className="input mt-1" value={transferForm.notes} onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setTransferModal(null)} className="btn-secondary text-xs">Cancel</button>
              <button type="submit" className="btn-primary text-xs">Transfer Stock</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
