import React, { useEffect, useState } from 'react';
import { Check, FileDown, RotateCcw } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/Modal.jsx';
import { downloadSaleInvoicePdf } from '../components/InvoicePdf.js';

export default function SalesPage({ initialTab = 'my_sales' }) {
  const { hasPerm, settings } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [tab, setTab] = useState(initialTab === 'sales_returns' ? 'returns' : 'sales');
  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [retModal, setRetModal] = useState(false);
  const [selectedSale, setSelectedSale] = useState(null);
  const [retItems, setRetItems] = useState([]);
  const [reason, setReason] = useState('');
  const [conditionStatus, setConditionStatus] = useState('sellable');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setTab(initialTab === 'sales_returns' ? 'returns' : 'sales');
  }, [initialTab]);

  const load = async () => {
    const [sRes, rRes] = await Promise.all([
      api(`/api/sales${initialTab === 'my_sales' ? '?mine=1' : ''}`),
      hasPerm('sales_returns', 'view') ? api('/api/sales/returns/list') : Promise.resolve({ returns: [] }),
    ]);
    setSales(sRes.sales || []);
    setReturns(rRes.returns || []);
  };

  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, [initialTab]);

  const openReturnForSale = async (saleId) => {
    const detail = await api(`/api/sales/${saleId}`);
    setSelectedSale(detail.sale);
    setRetItems(detail.items.map((it) => ({ ...it, return_qty: 0 })));
    setRetModal(true);
  };

  const submitReturn = async (e) => {
    e.preventDefault();
    const items = retItems.filter((i) => Number(i.return_qty) > 0).map((i) => ({ batch_id: i.batch_id, quantity: Number(i.return_qty) }));
    if (items.length === 0) return setMsg('Select at least one item quantity to return');
    await api('/api/sales/returns', {
      method: 'POST',
      body: { sale_id: selectedSale.id, items, reason, condition_status: conditionStatus },
    });
    setRetModal(false);
    setMsg('Sales return recorded');
    load();
  };

  const approveReturn = async (id) => {
    await api(`/api/sales/returns/${id}/approve`, { method: 'POST', body: { condition_status: 'sellable' } });
    setMsg('Sales return approved & stock updated');
    load();
  };

  const downloadPdf = async (id) => {
    const detail = await api(`/api/sales/${id}`);
    downloadSaleInvoicePdf(detail.sale, detail.items, settings);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <button onClick={() => setTab('sales')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'sales' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
            {initialTab === 'my_sales' ? 'My Sales & Bills' : 'All Sales'}
          </button>
          {hasPerm('sales_returns', 'view') && (
            <button onClick={() => setTab('returns')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'returns' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Sales Returns
            </button>
          )}
        </div>
        {msg && <span className="rounded bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{msg}</span>}
      </div>

      {tab === 'sales' ? (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Cashier</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sales.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold">{s.invoice_no}</td>
                  <td className="px-4 py-3 text-slate-500">{s.sale_date}</td>
                  <td className="px-4 py-3">{s.customer_name}</td>
                  <td className="px-4 py-3 text-slate-500">{s.cashier_name}</td>
                  <td className="px-4 py-3 text-right font-semibold">{cur}{Number(s.grand_total).toFixed(2)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">{cur}{Number(s.paid_amount).toFixed(2)}</td>
                  <td className="px-4 py-3 text-right text-rose-600">{cur}{Number(s.due_amount).toFixed(2)}</td>
                  <td className="px-4 py-3 uppercase text-[11px]">{s.status === 'voided' ? 'Voided' : s.payment_status}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button onClick={() => downloadPdf(s.id)} className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline">
                      <FileDown className="h-3.5 w-3.5" /> PDF
                    </button>
                    {s.status !== 'voided' && hasPerm('sales_returns', 'add') && (
                      <button onClick={() => openReturnForSale(s.id)} className="inline-flex items-center gap-1 text-amber-700 font-semibold hover:underline">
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
                <th className="px-4 py-3">Original Invoice</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Condition</th>
                <th className="px-4 py-3 text-right">Refund</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-semibold">{r.return_no}</td>
                  <td className="px-4 py-3">{r.invoice_no}</td>
                  <td className="px-4 py-3">{r.customer_name}</td>
                  <td className="px-4 py-3 capitalize">{r.condition_status}</td>
                  <td className="px-4 py-3 text-right font-semibold">{cur}{Number(r.refund_amount).toFixed(2)}</td>
                  <td className="px-4 py-3 capitalize">{r.status}</td>
                  <td className="px-4 py-3 text-right">
                    {r.status === 'pending' && hasPerm('sales_returns', 'approve') && (
                      <button onClick={() => approveReturn(r.id)} className="btn-primary py-1 px-2.5 text-[11px]">
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={retModal} onClose={() => setRetModal(false)} title={`Create Sales Return (${selectedSale?.invoice_no || ''})`}>
        <form onSubmit={submitReturn} className="space-y-3 text-xs">
          <table className="w-full text-left border border-slate-200">
            <thead className="bg-slate-50">
              <tr><th className="p-2">Medicine</th><th className="p-2">Batch</th><th className="p-2 text-right">Sold</th><th className="p-2 text-right">Return Qty</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {retItems.map((it, idx) => (
                <tr key={it.id}>
                  <td className="p-2 font-semibold">{it.medicine_name}</td>
                  <td className="p-2 font-mono">{it.batch_number}</td>
                  <td className="p-2 text-right">{it.quantity}</td>
                  <td className="p-2 text-right">
                    <input
                      type="number"
                      min="0"
                      max={it.quantity}
                      className="input w-20 py-1 text-right text-xs"
                      value={it.return_qty}
                      onChange={(e) => setRetItems((prev) => prev.map((x, i) => (i === idx ? { ...x, return_qty: e.target.value } : x)))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-medium text-slate-700">Returned Medicine Condition</label>
              <select className="input mt-1" value={conditionStatus} onChange={(e) => setConditionStatus(e.target.value)}>
                <option value="sellable">Sellable (Restock to batch)</option>
                <option value="damaged">Damaged (Do not restock)</option>
                <option value="expired">Expired (Quarantine)</option>
              </select>
            </div>
            <div>
              <label className="font-medium text-slate-700">Return Reason</label>
              <input className="input mt-1" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Doctor changed prescription..." required />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRetModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">Submit Return</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
