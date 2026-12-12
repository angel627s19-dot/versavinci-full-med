import React, { useEffect, useState } from 'react';
import { Check, Plus, RotateCcw, Upload } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/Modal.jsx';

export default function PurchasesPage({ initialTab = 'purchases' }) {
  const { hasPerm, settings } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [tab, setTab] = useState(initialTab === 'purchase_returns' ? 'returns' : 'purchases');
  const [purchases, setPurchases] = useState([]);
  const [returns, setReturns] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [newModal, setNewModal] = useState(false);
  const [msg, setMsg] = useState('');

  const [form, setForm] = useState({
    supplier_id: '',
    supplier_invoice_ref: '',
    purchase_date: new Date().toISOString().slice(0, 10),
    paid_amount: 0,
    items: [{ medicine_id: '', batch_number: '', expiry_date: '', pack_quantity: 1, units_per_pack: 10, pack_rate: 100, pack_mrp: 150, pack_retail_price: 130, pack_wholesale_price: 110, free_quantity: 0, gst_rate: 5 }],
  });

  useEffect(() => {
    setTab(initialTab === 'purchase_returns' ? 'returns' : 'purchases');
  }, [initialTab]);

  const load = async () => {
    const [pRes, supRes, medRes, retRes] = await Promise.all([
      api('/api/purchases'),
      api('/api/parties/suppliers'),
      api('/api/catalog/medicines'),
      hasPerm('purchase_returns', 'view') ? api('/api/purchases/returns/list') : Promise.resolve({ returns: [] }),
    ]);
    setPurchases(pRes.purchases || []);
    setSuppliers(supRes.suppliers || []);
    setMedicines(medRes.medicines || []);
    setReturns(retRes.returns || []);
  };

  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, []);

  const submitPurchase = async (e) => {
    e.preventDefault();
    try {
      await api('/api/purchases', { method: 'POST', body: form });
      setNewModal(false);
      setMsg('Purchase saved');
      load();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const approvePurchase = async (id) => {
    await api(`/api/purchases/${id}/approve`, { method: 'POST' });
    setMsg('Purchase approved and stock updated');
    load();
  };

  const uploadInvoice = async (id, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('invoice', file);
    await api(`/api/purchases/${id}/upload-invoice`, { method: 'POST', body: fd });
    setMsg('Supplier invoice attached');
    load();
  };

  const createPurchaseReturn = async (purchaseId) => {
    const detail = await api(`/api/purchases/${purchaseId}`);
    if (!detail.items.length) return;
    const first = detail.items[0];
    const qty = Number(window.prompt(`Return quantity for ${first.medicine_name} (Batch ${first.batch_number}):`, '1'));
    if (!qty || qty <= 0) return;
    await api('/api/purchases/returns', {
      method: 'POST',
      body: {
        purchase_id: purchaseId,
        reason: 'Supplier return',
        items: [{ batch_id: first.batch_id, quantity: qty, unit_rate: first.purchase_rate }],
      },
    });
    setMsg('Purchase return recorded & supplier credit adjusted');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button onClick={() => setTab('purchases')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'purchases' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
            Purchases & Receiving
          </button>
          {hasPerm('purchase_returns', 'view') && (
            <button onClick={() => setTab('returns')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'returns' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Purchase Returns
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {msg && <span className="rounded bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{msg}</span>}
          {hasPerm('purchases', 'add') && (
            <button onClick={() => setNewModal(true)} className="btn-primary text-xs">
              <Plus className="h-4 w-4" /> New Purchase Entry
            </button>
          )}
        </div>
      </div>

      {tab === 'purchases' ? (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Purchase No</th>
                <th className="px-4 py-3">Supplier Ref</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-semibold">{p.purchase_invoice_no}</td>
                  <td className="px-4 py-3 text-slate-500">{p.supplier_invoice_ref || '—'}</td>
                  <td className="px-4 py-3">{p.supplier_name}</td>
                  <td className="px-4 py-3">{p.purchase_date}</td>
                  <td className="px-4 py-3 text-right font-semibold">{cur}{Number(p.total_amount).toFixed(2)}</td>
                  <td className="px-4 py-3 text-right text-rose-600">{cur}{Number(p.balance_amount).toFixed(2)}</td>
                  <td className="px-4 py-3 capitalize">{p.status}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {p.status !== 'received' && hasPerm('purchase_approval', 'approve') && (
                      <button onClick={() => approvePurchase(p.id)} className="btn-primary py-1 px-2 text-[11px]">
                        <Check className="h-3.5 w-3.5" /> Approve & Receive
                      </button>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1 text-slate-600 hover:text-teal-700">
                      <Upload className="h-3.5 w-3.5" /> {p.invoice_file_url ? 'Attached' : 'Invoice'}
                      <input type="file" className="hidden" onChange={(e) => uploadInvoice(p.id, e.target.files?.[0])} />
                    </label>
                    {p.status === 'received' && hasPerm('purchase_returns', 'add') && (
                      <button onClick={() => createPurchaseReturn(p.id)} className="inline-flex items-center gap-1 text-amber-700 hover:underline">
                        <RotateCcw className="h-3.5 w-3.5" /> Return
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Return No</th>
                <th className="px-4 py-3">Purchase Invoice</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Credit Adj.</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{r.return_no}</td>
                  <td className="px-4 py-3">{r.purchase_invoice_no}</td>
                  <td className="px-4 py-3">{r.supplier_name}</td>
                  <td className="px-4 py-3">{r.return_date}</td>
                  <td className="px-4 py-3 text-right font-semibold">{cur}{Number(r.credit_adjustment).toFixed(2)}</td>
                  <td className="px-4 py-3 capitalize">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={newModal} onClose={() => setNewModal(false)} title="Add Purchase / Goods Receipt" maxWidth="max-w-4xl">
        <form onSubmit={submitPurchase} className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="font-medium text-slate-700">Supplier *</label>
              <select className="input mt-1" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })} required>
                <option value="">Select supplier...</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="font-medium text-slate-700">Supplier Invoice Ref</label>
              <input className="input mt-1" value={form.supplier_invoice_ref} onChange={(e) => setForm({ ...form, supplier_invoice_ref: e.target.value })} />
            </div>
            <div>
              <label className="font-medium text-slate-700">Purchase Date</label>
              <input type="date" className="input mt-1" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} />
            </div>
            <div>
              <label className="font-medium text-slate-700">Paid Amount</label>
              <input type="number" step="0.01" className="input mt-1" value={form.paid_amount} onChange={(e) => setForm({ ...form, paid_amount: e.target.value })} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">Unified Stock Line Items (Enter Strip MRP / Retail / Wholesale → Auto-Divided by Meds/Strip)</span>
              <button
                type="button"
                onClick={() => setForm({ ...form, items: [...form.items, { medicine_id: '', batch_number: '', expiry_date: '', pack_quantity: 1, units_per_pack: 10, pack_rate: 100, pack_mrp: 150, pack_retail_price: 130, pack_wholesale_price: 110, free_quantity: 0, gst_rate: 5 }] })}
                className="btn-secondary py-1 text-[11px]"
              >
                + Add Line
              </button>
            </div>
            {form.items.map((it, idx) => {
              const units = Math.max(1, Number(it.units_per_pack || 1));
              const totalPcs = Math.round(Number(it.pack_quantity || 0) * units);
              const perPcCost = Number(it.pack_rate || 0) / units;
              const perPcMrp = Number(it.pack_mrp || 0) / units;
              const perPcRetail = Number(it.pack_retail_price || 0) / units;
              const perPcWholesale = Number(it.pack_wholesale_price || 0) / units;
              return (
                <div key={idx} className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <div className="grid gap-2 sm:grid-cols-6">
                    <select
                      className="input sm:col-span-2 text-xs"
                      value={it.medicine_id}
                      onChange={(e) => {
                        const med = medicines.find((m) => String(m.id) === e.target.value);
                        const u = Math.max(1, Number(med?.units_per_pack || 10));
                        setForm({
                          ...form,
                          items: form.items.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  medicine_id: e.target.value,
                                  units_per_pack: u,
                                  pack_rate: med ? Number((med.pack_purchase_price || med.purchase_price * u).toFixed(2)) : x.pack_rate,
                                  pack_mrp: med ? Number((med.pack_mrp || med.mrp * u).toFixed(2)) : x.pack_mrp,
                                  pack_retail_price: med ? Number((med.pack_retail_price || med.selling_price * u).toFixed(2)) : x.pack_retail_price,
                                  pack_wholesale_price: med ? Number((med.pack_wholesale_price || (med.wholesale_price || 0) * u).toFixed(2)) : x.pack_wholesale_price,
                                  gst_rate: med?.gst_rate ?? 5,
                                }
                              : x
                          ),
                        });
                      }}
                      required
                    >
                      <option value="">Medicine...</option>
                      {medicines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <input className="input text-xs" placeholder="Batch #" value={it.batch_number} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, batch_number: e.target.value } : x)) })} required />
                    <input type="date" className="input text-xs" value={it.expiry_date} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, expiry_date: e.target.value } : x)) })} required />
                    <div>
                      <label className="text-[10px] text-slate-500">Strips Filled</label>
                      <input type="number" min="1" className="input text-xs" value={it.pack_quantity} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, pack_quantity: e.target.value } : x)) })} required />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">Meds / Strip (10/15)</label>
                      <input type="number" min="1" className="input text-xs" value={it.units_per_pack} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, units_per_pack: e.target.value } : x)) })} required />
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div>
                      <label className="text-[10px] text-slate-500">Strip Cost (₹)</label>
                      <input type="number" step="0.01" className="input text-xs" value={it.pack_rate} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, pack_rate: e.target.value } : x)) })} required />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">Strip MRP (₹)</label>
                      <input type="number" step="0.01" className="input text-xs" value={it.pack_mrp} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, pack_mrp: e.target.value } : x)) })} required />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">Strip Retail (₹)</label>
                      <input type="number" step="0.01" className="input text-xs" value={it.pack_retail_price} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, pack_retail_price: e.target.value } : x)) })} required />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-500">Strip Wholesale (₹)</label>
                      <input type="number" step="0.01" className="input text-xs" value={it.pack_wholesale_price} onChange={(e) => setForm({ ...form, items: form.items.map((x, i) => (i === idx ? { ...x, pack_wholesale_price: e.target.value } : x)) })} required />
                    </div>
                  </div>
                  <div className="rounded bg-teal-50 px-3 py-2 text-[11px] font-medium text-teal-900 flex flex-wrap gap-x-4 gap-y-1">
                    <span>1 Med Cost: <b>{cur}{perPcCost.toFixed(2)}</b></span>
                    <span>1 Med MRP: <b>{cur}{perPcMrp.toFixed(2)}</b></span>
                    <span>1 Med Retail: <b>{cur}{perPcRetail.toFixed(2)}</b></span>
                    <span>1 Med Wholesale: <b>{cur}{perPcWholesale.toFixed(2)}</b></span>
                    <span className="ml-auto font-bold text-teal-800">Unified Stock Filled: +{totalPcs} meds</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setNewModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">Save Purchase</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
