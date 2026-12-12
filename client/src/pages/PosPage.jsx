import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, FileDown, Plus, Printer, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { downloadSaleInvoicePdf } from '../components/InvoicePdf.js';

const CUSTOMER_TIERS = [
  { id: 'normal', label: 'Normal Customer', disc: 18, tax: 5, hint: '18% Disc + 5% Tax' },
  { id: 'little_special', label: 'Little Special', disc: 20, tax: 5, hint: '20% Disc + 5% Tax' },
  { id: 'more_special', label: 'More Special', disc: 20.5, tax: 5, hint: '20.5% Disc + 5% Tax' },
  { id: 'custom', label: 'Custom %', disc: 0, tax: 5, hint: 'Manual Discount' },
];

export default function PosPage() {
  const { settings, hasPerm, isAdminPanel } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [q, setQ] = useState('');
  const [catalog, setCatalog] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [cart, setCart] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [saleType, setSaleType] = useState('retail'); // retail | wholesale | custom
  const [customerTier, setCustomerTier] = useState('normal'); // normal | little_special | more_special | custom
  const [discountPct, setDiscountPct] = useState(18);
  const [taxRate, setTaxRate] = useState(5);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [splitMode, setSplitMode] = useState(false);
  const [splitPayments, setSplitPayments] = useState([{ payment_mode: 'cash', amount: '' }, { payment_mode: 'upi', amount: '' }]);
  const [paidAmount, setPaidAmount] = useState('');
  const [txRef, setTxRef] = useState('');
  const [lastInvoice, setLastInvoice] = useState(null);
  const [recentSales, setRecentSales] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    const [posRes, custRes, salesRes] = await Promise.all([
      api(`/api/sales/pos/search?q=${encodeURIComponent(q)}`),
      api('/api/parties/customers'),
      api('/api/sales'),
    ]);
    setCatalog(posRes.medicines || []);
    setCustomers(custRes.customers || []);
    setRecentSales((salesRes.sales || []).slice(0, 8));
  };

  useEffect(() => {
    loadData().catch((e) => setError(e.message));
  }, [q]);

  const pickUnitPrice = (med, batch, mode) => {
    if (mode === 'wholesale') {
      return Number(batch.wholesale_price > 0 ? batch.wholesale_price : (med.wholesale_price > 0 ? med.wholesale_price : batch.selling_price));
    }
    if (mode === 'custom') {
      return Number(batch.custom_price ?? med.custom_price ?? batch.selling_price);
    }
    return Number(batch.selling_price || med.selling_price);
  };

  const handleSaleTypeChange = (nextType) => {
    setSaleType(nextType);
    setCart((prev) =>
      prev.map((item) => ({
        ...item,
        price_mode: nextType,
        unit_price:
          nextType === 'wholesale'
            ? item.wholesale_price
            : nextType === 'custom'
            ? item.custom_price ?? item.retail_price
            : item.retail_price,
      }))
    );
  };

  const handleTierChange = (tierId) => {
    setCustomerTier(tierId);
    const tier = CUSTOMER_TIERS.find((t) => t.id === tierId);
    if (tier && tierId !== 'custom') {
      setDiscountPct(tier.disc);
      setTaxRate(tier.tax);
    }
  };

  const addToCart = (med, batch) => {
    setError('');
    if (batch.is_expired || batch.is_blocked) {
      setError(`Batch ${batch.batch_number} of ${med.name} is ${batch.is_expired ? 'expired' : 'blocked'} and cannot be billed.`);
      return;
    }
    const retailPrice = Number(batch.selling_price || med.selling_price);
    const wholesalePrice = Number(batch.wholesale_price > 0 ? batch.wholesale_price : (med.wholesale_price > 0 ? med.wholesale_price : retailPrice));
    const customPrice = batch.custom_price ?? med.custom_price ?? null;

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.batch_id === batch.id);
      if (idx >= 0) {
        const next = [...prev];
        if (next[idx].quantity < batch.quantity) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        }
        return next;
      }
      return [
        ...prev,
        {
          batch_id: batch.id,
          medicine_id: med.id,
          name: med.name,
          batch_number: batch.batch_number,
          expiry_date: batch.expiry_date,
          available: batch.quantity,
          units_per_pack: batch.units_per_pack || med.units_per_pack || 10,
          quantity: 1,
          price_mode: saleType,
          retail_price: retailPrice,
          wholesale_price: wholesalePrice,
          custom_price: customPrice !== null ? Number(customPrice) : null,
          unit_price: pickUnitPrice(med, batch, saleType),
          gst_rate: Number(taxRate || 5),
          discount_percent: 0,
        },
      ];
    });
  };

  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const subtotal = cart.reduce((s, i) => s + i.quantity * i.unit_price * (1 - i.discount_percent / 100), 0);
  const billDiscAmt = round2(subtotal * (Number(discountPct || 0) / 100));
  const taxableValue = Math.max(0, round2(subtotal - billDiscAmt));
  const taxTotal = round2(taxableValue * (Number(taxRate || 0) / 100));
  const grandTotal = round2(taxableValue + taxTotal);

  const checkout = async () => {
    setError('');
    if (cart.length === 0) return setError('Cart is empty');
    setBusy(true);
    try {
      const payload = {
        customer_id: customerId || null,
        sale_type: saleType,
        customer_tier: customerTier,
        discount_percent: Number(discountPct || 0),
        tax_rate: Number(taxRate || 5),
        payment_mode: paymentMode,
        transaction_ref: txRef || null,
        items: cart.map((i) => ({
          batch_id: i.batch_id,
          quantity: Number(i.quantity),
          price_mode: i.price_mode || saleType,
          ...(isAdminPanel || i.price_mode !== 'custom' ? { unit_price: Number(i.unit_price) } : {}),
          discount_percent: Number(i.discount_percent || 0),
          gst_rate: Number(taxRate || 5),
        })),
      };
      if (splitMode) {
        payload.split_payments = splitPayments.filter((p) => Number(p.amount) > 0).map((p) => ({ payment_mode: p.payment_mode, amount: Number(p.amount) }));
      } else if (paidAmount !== '') {
        payload.paid_amount = Number(paidAmount);
      }

      const res = await api('/api/sales', { method: 'POST', body: payload });
      const detail = await api(`/api/sales/${res.sale.id}`);
      setLastInvoice(detail);
      setCart([]);
      setPaidAmount('');
      setTxRef('');
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleBarcodeEnter = (e) => {
    if (e.key !== 'Enter' || !q.trim()) return;
    const exact = catalog.find((m) => m.barcode === q.trim() || m.medicine_code.toLowerCase() === q.trim().toLowerCase());
    if (exact && exact.batches.length > 0) {
      const validBatch = exact.batches.find((b) => !b.is_expired && !b.is_blocked);
      if (validBatch) {
        addToCart(exact, validBatch);
        setQ('');
      }
    }
  };

  const viewInvoice = async (id) => {
    const detail = await api(`/api/sales/${id}`);
    setLastInvoice(detail);
  };

  const voidInvoice = async (id) => {
    const reason = window.prompt('Reason for voiding/cancelling this invoice:');
    if (!reason) return;
    await api(`/api/sales/${id}/void`, { method: 'POST', body: { reason } });
    loadData();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Medicine & Unified Batch Search */}
      <div className="space-y-4 lg:col-span-7">
        <div className="card p-4 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              placeholder="Scan barcode or search medicine name / generic / code (Press Enter to auto-add)..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={handleBarcodeEnter}
              autoFocus
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="max-h-[460px] space-y-2.5 overflow-y-auto pr-1">
            {catalog.map((m) => (
              <div key={m.id} className="rounded-lg border border-slate-200 p-3 hover:border-teal-400 transition">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {m.name} {m.is_prescription_required ? <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">Rx</span> : null}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {m.generic_name} • {m.units_per_pack || 10} pcs/pack • Rack {m.rack_location || '—'}
                    </p>
                  </div>
                  <div className="text-right text-[11px]">
                    <div className="font-semibold text-teal-700">Retail {cur}{Number(m.selling_price).toFixed(2)}/pc</div>
                    <div className="font-semibold text-blue-700">Wholesale {cur}{Number(m.wholesale_price || m.selling_price).toFixed(2)}/pc</div>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {m.batches.length === 0 ? (
                    <span className="text-[11px] font-medium text-rose-600">Out of stock</span>
                  ) : (
                    m.batches.map((b) => {
                      const blocked = b.is_expired || b.is_blocked;
                      const displayRate = pickUnitPrice(m, b, saleType);
                      return (
                        <button
                          key={b.id}
                          disabled={blocked}
                          onClick={() => addToCart(m, b)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                            blocked
                              ? 'cursor-not-allowed border-rose-200 bg-rose-50 text-rose-600 line-through'
                              : 'border-teal-200 bg-teal-50/70 text-teal-900 hover:bg-teal-100'
                          }`}
                        >
                          {blocked ? <Ban className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          <span>Batch {b.batch_number}</span>
                          <span className="text-slate-500">• Exp {b.expiry_date}</span>
                          <span className="font-bold">({b.quantity} pcs)</span>
                          <span className="font-semibold text-teal-800">{cur}{displayRate.toFixed(2)}/pc</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Bills */}
        <div className="card overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-800">Recent Invoices</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Type / Tier</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentSales.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2 font-semibold">{s.invoice_no}</td>
                    <td className="px-3 py-2">{s.customer_name}</td>
                    <td className="px-3 py-2 capitalize text-[11px] text-slate-600">
                      {s.sale_type || 'retail'} • {(s.customer_tier || 'normal').replace('_', ' ')}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        s.status === 'voided' ? 'bg-rose-100 text-rose-700' : s.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {s.status === 'voided' ? 'Voided' : s.payment_status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold">{cur}{Number(s.grand_total).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right space-x-1">
                      <button onClick={() => viewInvoice(s.id)} className="text-teal-700 font-semibold hover:underline">PDF / Reprint</button>
                      {s.status !== 'voided' && hasPerm('sales_cancel', 'approve') && (
                        <button onClick={() => voidInvoice(s.id)} className="ml-2 text-rose-600 font-semibold hover:underline">Void</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right: Billing Cart, Sale Type, Sell Rate Tier & Checkout */}
      <div className="space-y-4 lg:col-span-5">
        <div className="card p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShoppingCart className="h-4 w-4 text-teal-700" /> Current Bill ({cart.length} items)
            </h2>
            <select className="input w-48 py-1.5 text-xs" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Walk-in Customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.mobile})</option>)}
            </select>
          </div>

          {/* 1. Sale Type: Retail vs Wholesale vs Custom */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Sale Type (Unified Stock)</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'retail', label: 'Retail' },
                { id: 'wholesale', label: 'Wholesale' },
                { id: 'custom', label: isAdminPanel ? 'Custom Price' : 'Owner Custom' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleSaleTypeChange(st.id)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                    saleType === st.id
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Sell Rate / Customer Discount Tier */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Sell Rate Tier (Discount + 5% Tax)</label>
            <div className="grid grid-cols-2 gap-1.5">
              {CUSTOMER_TIERS.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => handleTierChange(tier.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-left transition ${
                    customerTier === tier.id
                      ? 'border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold">{tier.label}</div>
                  <div className="text-[10px] text-slate-500">{tier.hint}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Cart Items (Quantity in pieces) */}
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Select a sellable batch on the left to start billing.</p>
            ) : (
              cart.map((item, idx) => (
                <div key={item.batch_id} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900">{item.name}</p>
                      <p className="text-[11px] text-slate-500">
                        Batch {item.batch_number} • Exp {item.expiry_date} • Avail {item.available} pcs
                      </p>
                    </div>
                    <button onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-500 hover:text-rose-700">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">Pcs:</span>
                      <input
                        type="number"
                        min="1"
                        max={item.available}
                        className="input w-16 py-1 text-center text-xs"
                        value={item.quantity}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(item.available, Number(e.target.value || 1)));
                          setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, quantity: val } : x)));
                        }}
                      />
                      <span className="text-[11px] text-slate-500">×</span>
                      {isAdminPanel && saleType === 'custom' ? (
                        <input
                          type="number"
                          step="0.01"
                          className="input w-20 py-1 text-right text-xs"
                          value={item.unit_price}
                          onChange={(e) => {
                            const p = Number(e.target.value || 0);
                            setCart((prev) => prev.map((x, i) => (i === idx ? { ...x, unit_price: p, price_mode: 'custom' } : x)));
                          }}
                        />
                      ) : (
                        <span className="font-semibold text-slate-800">{cur}{Number(item.unit_price).toFixed(2)}/pc</span>
                      )}
                    </div>
                    <span className="font-bold text-slate-900">{cur}{(item.quantity * item.unit_price).toFixed(2)}</span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals & Payment */}
          <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Base Price (N × Price/pc)</span><span>{cur}{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Tier Discount ({discountPct}%)</span>
              {customerTier === 'custom' ? (
                <div className="flex items-center gap-1">
                  <input type="number" step="0.5" min="0" max="50" className="input w-16 py-0.5 text-right text-xs" value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} />
                  <span>-{cur}{billDiscAmt.toFixed(2)}</span>
                </div>
              ) : (
                <span className="text-emerald-700 font-semibold">-{cur}{billDiscAmt.toFixed(2)}</span>
              )}
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Taxable Value</span><span>{cur}{taxableValue.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Tax ({taxRate}% GST — CGST {Number(taxRate) / 2}% + SGST {Number(taxRate) / 2}%)</span>
              <span className="font-semibold">+{cur}{taxTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
              <span>Grand Total</span><span className="text-teal-700">{cur}{grandTotal.toFixed(2)}</span>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Payment Mode</span>
              <label className="flex items-center gap-1.5 text-[11px] text-teal-700 font-medium cursor-pointer">
                <input type="checkbox" checked={splitMode} onChange={(e) => setSplitMode(e.target.checked)} /> Split Payment
              </label>
            </div>

            {!splitMode ? (
              <div className="grid grid-cols-2 gap-2">
                <select className="input text-xs" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                  <option value="bank">Bank Transfer</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  className="input text-xs"
                  placeholder={`Paid (${grandTotal.toFixed(2)})`}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                />
                <input
                  className="input col-span-2 text-xs"
                  placeholder="UPI / Card Reference (optional)"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-2">
                {splitPayments.map((sp, i) => (
                  <div key={i} className="grid grid-cols-2 gap-2">
                    <select
                      className="input text-xs"
                      value={sp.payment_mode}
                      onChange={(e) => setSplitPayments((prev) => prev.map((x, idx) => (idx === i ? { ...x, payment_mode: e.target.value } : x)))}
                    >
                      <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank">Bank</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      className="input text-xs"
                      placeholder="Amount"
                      value={sp.amount}
                      onChange={(e) => setSplitPayments((prev) => prev.map((x, idx) => (idx === i ? { ...x, amount: e.target.value } : x)))}
                    />
                  </div>
                ))}
              </div>
            )}

            <button onClick={checkout} disabled={busy || cart.length === 0} className="btn-primary w-full py-2.5 text-sm">
              {busy ? 'Generating Invoice...' : `Complete Sale & Generate Invoice (${cur}${grandTotal.toFixed(2)})`}
            </button>
          </div>
        </div>

        {/* Last Invoice Actions */}
        {lastInvoice && (
          <div className="card border-teal-300 bg-teal-50/70 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-bold text-teal-900">
                <CheckCircle2 className="h-4 w-4 text-teal-700" /> Invoice {lastInvoice.sale.invoice_no}
              </span>
              <span className="font-bold text-slate-900">{cur}{Number(lastInvoice.sale.grand_total).toFixed(2)}</span>
            </div>
            <p className="text-slate-600">
              Customer: {lastInvoice.sale.customer_name} • Mode: <b className="capitalize">{lastInvoice.sale.sale_type || 'retail'}</b> • Paid: {cur}{Number(lastInvoice.sale.paid_amount).toFixed(2)} • Due: {cur}{Number(lastInvoice.sale.due_amount).toFixed(2)}
            </p>
            <div className="flex gap-2 pt-1">
              <button onClick={() => downloadSaleInvoicePdf(lastInvoice.sale, lastInvoice.items, settings)} className="btn-primary text-xs">
                <FileDown className="h-3.5 w-3.5" /> Download PDF Invoice
              </button>
              <button onClick={() => window.print()} className="btn-secondary text-xs">
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
