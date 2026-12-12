import React, { useEffect, useState } from 'react';
import { Download, Edit, Eye, Plus, Printer, Search, Upload } from 'lucide-react';
import { api, getToken } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/Modal.jsx';
import BarcodeSvg from '../components/BarcodeSvg.jsx';

export default function MedicinesPage({ initialTab = 'medicines' }) {
  const { hasPerm, settings, isAdminPanel } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [tab, setTab] = useState(initialTab);
  const [q, setQ] = useState('');
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [manufacturers, setManufacturers] = useState([]);
  const [msg, setMsg] = useState('');

  const [medModal, setMedModal] = useState(false);
  const [editingMed, setEditingMed] = useState(null);
  const [detailModal, setDetailModal] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', description: '' });
  const [mfgForm, setMfgForm] = useState({ company_name: '', contact_person: '', mobile: '', email: '', address: '', gst_number: '' });

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadAll = async () => {
    const [mRes, cRes, mfRes] = await Promise.all([
      api(`/api/catalog/medicines?q=${encodeURIComponent(q)}`),
      api('/api/catalog/categories'),
      api('/api/catalog/manufacturers'),
    ]);
    setMedicines(mRes.medicines || []);
    setCategories(cRes.categories || []);
    setManufacturers(mfRes.manufacturers || []);
  };

  useEffect(() => {
    loadAll().catch((e) => setMsg(e.message));
  }, [q]);

  const openNewMed = () => {
    setEditingMed({
      medicine_code: `MED-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: `890${Math.floor(1000000000 + Math.random() * 8999999999)}`,
      name: '',
      generic_name: '',
      brand_name: '',
      category_id: categories[0]?.id || '',
      manufacturer_id: manufacturers[0]?.id || '',
      composition: '',
      dosage_form: 'Tablet',
      hsn_code: '3004',
      units_per_pack: 10,
      pack_purchase_price: 100,
      pack_mrp: 150,
      pack_retail_price: 130,
      pack_wholesale_price: 110,
      purchase_price: 10,
      selling_price: 13,
      wholesale_price: 11,
      custom_price: '',
      mrp: 15,
      gst_rate: 5,
      min_stock: 15,
      rack_location: '',
      is_prescription_required: false,
    });
    setMedModal(true);
  };

  const saveMedicine = async (e) => {
    e.preventDefault();
    try {
      if (editingMed.id) {
        await api(`/api/catalog/medicines/${editingMed.id}`, { method: 'PUT', body: editingMed });
        setMsg('Medicine updated');
      } else {
        await api('/api/catalog/medicines', { method: 'POST', body: editingMed });
        setMsg('Medicine added to catalogue');
      }
      setMedModal(false);
      loadAll();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const viewDetail = async (id) => {
    const res = await api(`/api/catalog/medicines/${id}`);
    setDetailModal(res);
  };

  const exportExcel = async () => {
    const res = await fetch('/api/catalog/medicines/export', {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'medicines_catalogue.xlsx';
    a.click();
  };

  const importExcel = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    const res = await api('/api/catalog/medicines/import', { method: 'POST', body: fd });
    setMsg(`Imported ${res.imported} medicines from Excel`);
    loadAll();
  };

  const saveCategory = async (e) => {
    e.preventDefault();
    await api('/api/catalog/categories', { method: 'POST', body: catForm });
    setCatForm({ name: '', description: '' });
    loadAll();
  };

  const saveManufacturer = async (e) => {
    e.preventDefault();
    await api('/api/catalog/manufacturers', { method: 'POST', body: mfgForm });
    setMfgForm({ company_name: '', contact_person: '', mobile: '', email: '', address: '', gst_number: '' });
    loadAll();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[
            { id: 'medicines', label: 'Medicines' },
            { id: 'categories', label: 'Categories' },
            { id: 'manufacturers', label: 'Manufacturers' },
            { id: 'barcodes', label: 'Barcodes & Labels' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === t.id ? 'bg-teal-700 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {msg && <span className="rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800">{msg}</span>}
      </div>

      {(tab === 'medicines' || tab === 'barcodes') && (
        <div className="card p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="input pl-9"
                placeholder="Search medicine name, generic, code or barcode..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {tab === 'medicines' && hasPerm('medicines', 'export') && (
                <button onClick={exportExcel} className="btn-secondary text-xs">
                  <Download className="h-4 w-4" /> Excel Export
                </button>
              )}
              {tab === 'medicines' && hasPerm('medicines', 'add') && (
                <label className="btn-secondary cursor-pointer text-xs">
                  <Upload className="h-4 w-4" /> Excel Import
                  <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={importExcel} />
                </label>
              )}
              {tab === 'medicines' && hasPerm('medicines', 'add') && (
                <button onClick={openNewMed} className="btn-primary text-xs">
                  <Plus className="h-4 w-4" /> Add Medicine
                </button>
              )}
              {tab === 'barcodes' && (
                <button onClick={() => window.print()} className="btn-primary text-xs">
                  <Printer className="h-4 w-4" /> Print Labels
                </button>
              )}
            </div>
          </div>

          {tab === 'medicines' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Code / Barcode</th>
                    <th className="px-3 py-2.5">Medicine & Generic</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Rack / Pack</th>
                    <th className="px-3 py-2.5 text-right">Retail / pc</th>
                    <th className="px-3 py-2.5 text-right">Wholesale / pc</th>
                    <th className="px-3 py-2.5 text-right">GST</th>
                    <th className="px-3 py-2.5 text-right">Stock (pcs)</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {medicines.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">{m.medicine_code}</div>
                        <div className="font-mono text-[11px] text-slate-400">{m.barcode || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {m.name} {m.is_prescription_required ? <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">Rx</span> : null}
                        </div>
                        <div className="text-[11px] text-slate-500">{m.generic_name} • {m.dosage_form}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{m.category_name || '—'}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        <div>{m.rack_location || '—'}</div>
                        <div className="text-[11px] text-slate-400">{m.units_per_pack || 10} pcs/pack</div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="font-semibold text-teal-800">{cur}{Number(m.selling_price).toFixed(2)}/pc</div>
                        <div className="text-[11px] text-slate-400">Strip {cur}{Number(m.pack_retail_price || m.selling_price * (m.units_per_pack || 10)).toFixed(2)} • MRP {cur}{Number(m.mrp).toFixed(2)}/pc</div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="font-semibold text-blue-700">{cur}{Number(m.wholesale_price || 0).toFixed(2)}/pc</div>
                        <div className="text-[11px] text-slate-400">Strip {cur}{Number(m.pack_wholesale_price || (m.wholesale_price || 0) * (m.units_per_pack || 10)).toFixed(2)}</div>
                        {m.custom_price != null && <div className="text-[11px] text-amber-700">Custom {cur}{Number(m.custom_price).toFixed(2)}/pc</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right">{m.gst_rate}%</td>
                      <td className="px-3 py-2.5 text-right">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${
                          m.sellable_stock === 0 ? 'bg-rose-100 text-rose-700' : m.sellable_stock <= m.min_stock ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {m.sellable_stock}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-1">
                        <button onClick={() => viewDetail(m.id)} className="rounded p-1 text-slate-500 hover:bg-slate-100" title="View Details">
                          <Eye className="h-4 w-4" />
                        </button>
                        {hasPerm('medicines', 'edit') && (
                          <button
                            onClick={() => {
                              const u = Math.max(1, Number(m.units_per_pack || 10));
                              setEditingMed({
                                ...m,
                                units_per_pack: u,
                                pack_purchase_price: m.pack_purchase_price || Number((Number(m.purchase_price || 0) * u).toFixed(2)),
                                pack_retail_price: m.pack_retail_price || Number((Number(m.selling_price || 0) * u).toFixed(2)),
                                pack_wholesale_price: m.pack_wholesale_price || Number((Number(m.wholesale_price || 0) * u).toFixed(2)),
                                pack_mrp: m.pack_mrp || Number((Number(m.mrp || 0) * u).toFixed(2)),
                              });
                              setMedModal(true);
                            }}
                            className="rounded p-1 text-teal-700 hover:bg-teal-50"
                            title="Edit"
                          >
                            <Edit className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {medicines.map((m) => (
                <div key={m.id} className="rounded-xl border border-slate-200 p-4 flex flex-col items-center text-center">
                  <p className="text-sm font-bold text-slate-900">{m.name}</p>
                  <p className="text-[11px] text-slate-500 mb-2">{m.medicine_code} • MRP {cur}{Number(m.mrp).toFixed(2)}</p>
                  <BarcodeSvg value={m.barcode || m.medicine_code} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'categories' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {hasPerm('categories', 'add') && (
            <form onSubmit={saveCategory} className="card p-5 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-slate-800">Add Category</h3>
              <input className="input" placeholder="Category name" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} required />
              <textarea className="input" rows={3} placeholder="Description" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} />
              <button className="btn-primary w-full text-xs">Save Category</button>
            </form>
          )}
          <div className="card overflow-hidden lg:col-span-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Category Name</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Medicines</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                    <td className="px-4 py-3 text-slate-600">{c.description}</td>
                    <td className="px-4 py-3 text-right font-semibold">{c.medicine_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'manufacturers' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {hasPerm('manufacturers', 'add') && (
            <form onSubmit={saveManufacturer} className="card p-5 space-y-3 h-fit">
              <h3 className="text-sm font-bold text-slate-800">Add Manufacturer</h3>
              <input className="input" placeholder="Company name" value={mfgForm.company_name} onChange={(e) => setMfgForm({ ...mfgForm, company_name: e.target.value })} required />
              <input className="input" placeholder="Contact person" value={mfgForm.contact_person} onChange={(e) => setMfgForm({ ...mfgForm, contact_person: e.target.value })} />
              <input className="input" placeholder="Mobile" value={mfgForm.mobile} onChange={(e) => setMfgForm({ ...mfgForm, mobile: e.target.value })} />
              <input className="input" placeholder="Email" value={mfgForm.email} onChange={(e) => setMfgForm({ ...mfgForm, email: e.target.value })} />
              <input className="input" placeholder="GST Number" value={mfgForm.gst_number} onChange={(e) => setMfgForm({ ...mfgForm, gst_number: e.target.value })} />
              <input className="input" placeholder="Address" value={mfgForm.address} onChange={(e) => setMfgForm({ ...mfgForm, address: e.target.value })} />
              <button className="btn-primary w-full text-xs">Save Manufacturer</button>
            </form>
          )}
          <div className="card overflow-hidden lg:col-span-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">GSTIN</th>
                  <th className="px-4 py-3 text-right">Medicines</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {manufacturers.map((mf) => (
                  <tr key={mf.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{mf.company_name}</td>
                    <td className="px-4 py-3 text-slate-600">{mf.contact_person} • {mf.mobile}</td>
                    <td className="px-4 py-3 font-mono">{mf.gst_number || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold">{mf.medicine_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Medicine Modal */}
      <Modal open={medModal} onClose={() => setMedModal(false)} title={editingMed?.id ? 'Edit Medicine' : 'Add New Medicine'}>
        {editingMed && (
          <form onSubmit={saveMedicine} className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-slate-600">Medicine Code *</label>
              <input className="input mt-1" value={editingMed.medicine_code} onChange={(e) => setEditingMed({ ...editingMed, medicine_code: e.target.value })} required />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Barcode</label>
              <input className="input mt-1" value={editingMed.barcode || ''} onChange={(e) => setEditingMed({ ...editingMed, barcode: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Medicine Name *</label>
              <input className="input mt-1" value={editingMed.name} onChange={(e) => setEditingMed({ ...editingMed, name: e.target.value })} required />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Generic Name</label>
              <input className="input mt-1" value={editingMed.generic_name || ''} onChange={(e) => setEditingMed({ ...editingMed, generic_name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Category</label>
              <select className="input mt-1" value={editingMed.category_id || ''} onChange={(e) => setEditingMed({ ...editingMed, category_id: e.target.value })}>
                <option value="">Select Category</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Manufacturer</label>
              <select className="input mt-1" value={editingMed.manufacturer_id || ''} onChange={(e) => setEditingMed({ ...editingMed, manufacturer_id: e.target.value })}>
                <option value="">Select Manufacturer</option>
                {manufacturers.map((mf) => <option key={mf.id} value={mf.id}>{mf.company_name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Composition</label>
              <input className="input mt-1" value={editingMed.composition || ''} onChange={(e) => setEditingMed({ ...editingMed, composition: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Dosage Form</label>
              <select className="input mt-1" value={editingMed.dosage_form || 'Tablet'} onChange={(e) => setEditingMed({ ...editingMed, dosage_form: e.target.value })}>
                {['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Other'].map((f) => <option key={f}>{f}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2 rounded-lg border border-teal-200 bg-teal-50/50 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-teal-900">Strip Prices → Auto-Divided by Meds/Strip for 1-Medicine Rate</span>
                {!isAdminPanel && <span className="text-[11px] text-amber-700">Owner/Admin required to edit retail/wholesale/custom prices</span>}
              </div>
              {(() => {
                const u = Math.max(1, Number(editingMed.units_per_pack || 10));
                const recalcAll = (nextState) => {
                  const units = Math.max(1, Number(nextState.units_per_pack || 1));
                  return {
                    ...nextState,
                    purchase_price: Number((Number(nextState.pack_purchase_price || 0) / units).toFixed(2)),
                    mrp: Number((Number(nextState.pack_mrp || 0) / units).toFixed(2)),
                    selling_price: Number((Number(nextState.pack_retail_price || 0) / units).toFixed(2)),
                    wholesale_price: Number((Number(nextState.pack_wholesale_price || 0) / units).toFixed(2)),
                  };
                };
                return (
                  <>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <label className="text-[11px] font-medium text-slate-600">Meds per Strip (e.g. 10 or 15)</label>
                        <input
                          type="number"
                          min="1"
                          className="input mt-1"
                          value={editingMed.units_per_pack ?? 10}
                          onChange={(e) => setEditingMed(recalcAll({ ...editingMed, units_per_pack: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-slate-600">Strip Purchase Cost (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          className="input mt-1"
                          value={editingMed.pack_purchase_price ?? ''}
                          onChange={(e) => setEditingMed(recalcAll({ ...editingMed, pack_purchase_price: e.target.value }))}
                        />
                        <p className="mt-0.5 text-[10px] text-slate-500">1 Med Cost: <b>{cur}{(Number(editingMed.pack_purchase_price || 0) / u).toFixed(2)}/pc</b></p>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-slate-600">Strip MRP (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          className="input mt-1"
                          value={editingMed.pack_mrp ?? ''}
                          onChange={(e) => setEditingMed(recalcAll({ ...editingMed, pack_mrp: e.target.value }))}
                        />
                        <p className="mt-0.5 text-[10px] text-slate-500">1 Med MRP: <b>{cur}{(Number(editingMed.pack_mrp || 0) / u).toFixed(2)}/pc</b></p>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3 pt-1">
                      <div>
                        <label className="text-[11px] font-medium text-slate-600">1. Strip Retail Price (₹) *</label>
                        <input
                          type="number"
                          step="0.01"
                          className="input mt-1"
                          value={editingMed.pack_retail_price ?? ''}
                          onChange={(e) => setEditingMed(recalcAll({ ...editingMed, pack_retail_price: e.target.value }))}
                          disabled={!isAdminPanel}
                        />
                        <p className="mt-0.5 text-[10px] text-teal-800">1 Med Retail: <b>{cur}{(Number(editingMed.pack_retail_price || 0) / u).toFixed(2)}/pc</b></p>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-slate-600">2. Strip Wholesale Price (₹) *</label>
                        <input
                          type="number"
                          step="0.01"
                          className="input mt-1"
                          value={editingMed.pack_wholesale_price ?? ''}
                          onChange={(e) => setEditingMed(recalcAll({ ...editingMed, pack_wholesale_price: e.target.value }))}
                          disabled={!isAdminPanel}
                        />
                        <p className="mt-0.5 text-[10px] text-blue-700">1 Med Wholesale: <b>{cur}{(Number(editingMed.pack_wholesale_price || 0) / u).toFixed(2)}/pc</b></p>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-slate-600">3. Custom Price / Med (₹)</label>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Optional owner price"
                          className="input mt-1"
                          value={editingMed.custom_price ?? ''}
                          onChange={(e) => setEditingMed({ ...editingMed, custom_price: e.target.value })}
                          disabled={!isAdminPanel}
                        />
                        <p className="mt-0.5 text-[10px] text-amber-700">Owner override per piece</p>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">GST % / HSN Code</label>
              <div className="flex gap-2 mt-1">
                <input type="number" step="0.5" className="input" value={editingMed.gst_rate ?? 12} onChange={(e) => setEditingMed({ ...editingMed, gst_rate: e.target.value })} />
                <input className="input" placeholder="HSN" value={editingMed.hsn_code || '3004'} onChange={(e) => setEditingMed({ ...editingMed, hsn_code: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Min Stock Alert</label>
              <input type="number" className="input mt-1" value={editingMed.min_stock ?? 10} onChange={(e) => setEditingMed({ ...editingMed, min_stock: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Rack / Shelf Location</label>
              <input className="input mt-1" value={editingMed.rack_location || ''} onChange={(e) => setEditingMed({ ...editingMed, rack_location: e.target.value })} />
            </div>
            <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={Boolean(editingMed.is_prescription_required)} onChange={(e) => setEditingMed({ ...editingMed, is_prescription_required: e.target.checked })} />
              Prescription Required (Schedule H / H1 control)
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMedModal(false)} className="btn-secondary text-xs">Cancel</button>
              <button type="submit" className="btn-primary text-xs">Save Medicine</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Medicine Details & Batch History Modal */}
      <Modal open={Boolean(detailModal)} onClose={() => setDetailModal(null)} title={detailModal?.medicine?.name || 'Medicine Details'}>
        {detailModal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
              <div><span className="text-slate-500">Code:</span> <b>{detailModal.medicine.medicine_code}</b></div>
              <div><span className="text-slate-500">Generic:</span> <b>{detailModal.medicine.generic_name}</b></div>
              <div><span className="text-slate-500">Composition:</span> <b>{detailModal.medicine.composition}</b></div>
              <div><span className="text-slate-500">Rack:</span> <b>{detailModal.medicine.rack_location || '—'}</b></div>
            </div>
            <div>
              <h4 className="mb-2 font-bold text-slate-800">Batches</h4>
              <table className="w-full text-left border border-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="p-2">Batch</th><th className="p-2">Expiry</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">MRP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailModal.batches.map((b) => (
                    <tr key={b.id}>
                      <td className="p-2 font-semibold">{b.batch_number}</td>
                      <td className="p-2">{b.expiry_date}</td>
                      <td className="p-2 text-right">{b.quantity}</td>
                      <td className="p-2 text-right">{cur}{b.mrp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h4 className="mb-2 font-bold text-slate-800">Stock Movement History</h4>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {detailModal.history.map((h) => (
                  <div key={h.id} className="flex justify-between rounded border border-slate-100 px-2.5 py-1.5">
                    <span><b>{h.txn_type}</b> ({h.batch_number}) — {h.notes}</span>
                    <span className={h.quantity_change >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                      {h.quantity_change >= 0 ? `+${h.quantity_change}` : h.quantity_change} (Bal: {h.balance_after})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
