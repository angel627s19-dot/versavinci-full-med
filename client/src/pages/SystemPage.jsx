import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Database, Download, History, RotateCcw, Save, Settings, User } from 'lucide-react';
import { api, getToken } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function SystemPage({ mode = 'notifications', onUnreadChange }) {
  const { user, setUser, loadSettings, hasPerm } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [logs, setLogs] = useState([]);
  const [backups, setBackups] = useState([]);
  const [settingsForm, setSettingsForm] = useState({});
  const [branches, setBranches] = useState([]);
  const [branchForm, setBranchForm] = useState({ name: '', code: '', address: '', phone: '' });
  const [profileForm, setProfileForm] = useState({ full_name: user?.full_name || '', email: user?.email || '', phone: user?.phone || '' });
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [loginHistory, setLoginHistory] = useState([]);
  const [msg, setMsg] = useState('');

  const load = async () => {
    if (mode === 'notifications') {
      const res = await api('/api/system/notifications');
      setNotifications(res.notifications || []);
      onUnreadChange?.((res.notifications || []).filter((n) => !n.is_read).length);
    } else if (mode === 'audit_logs') {
      const res = await api('/api/system/audit-logs');
      setLogs(res.logs || []);
    } else if (mode === 'backup') {
      const res = await api('/api/system/backups');
      setBackups(res.backups || []);
    } else if (mode === 'settings') {
      const res = await api('/api/system/settings');
      setSettingsForm(res.settings || {});
      setBranches(res.branches || []);
    } else if (mode === 'profile') {
      const res = await api('/api/auth/me');
      setProfileForm({ full_name: res.user.full_name || '', email: res.user.email || '', phone: res.user.phone || '' });
      setLoginHistory(res.loginHistory || []);
    }
  };

  useEffect(() => {
    setMsg('');
    load().catch((e) => setMsg(e.message));
  }, [mode]);

  const markAllRead = async () => {
    await api('/api/system/notifications/read-all', { method: 'POST' });
    load();
  };

  const createBackup = async () => {
    const res = await api('/api/system/backups/create', { method: 'POST' });
    setMsg(`Backup created: ${res.filename}`);
    load();
  };

  const downloadBackup = async (filename) => {
    const res = await fetch(`/api/system/backups/${encodeURIComponent(filename)}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  const restoreBackup = async (filename) => {
    if (!window.confirm(`Restore database from ${filename}? Current data will be replaced.`)) return;
    await api('/api/system/backups/restore', { method: 'POST', body: { filename } });
    setMsg(`Restored from ${filename}`);
  };

  const saveSettings = async (e) => {
    e.preventDefault();
    await api('/api/system/settings', { method: 'PUT', body: settingsForm });
    await loadSettings();
    setMsg('Store settings saved');
  };

  const addBranch = async (e) => {
    e.preventDefault();
    await api('/api/system/branches', { method: 'POST', body: branchForm });
    setBranchForm({ name: '', code: '', address: '', phone: '' });
    setMsg('Branch added');
    load();
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    const res = await api('/api/auth/profile', { method: 'PUT', body: profileForm });
    setUser((prev) => ({ ...prev, ...res.user }));
    setMsg('Profile updated');
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/change-password', { method: 'POST', body: pwForm });
      setPwForm({ current_password: '', new_password: '' });
      setMsg('Password changed successfully');
    } catch (err) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {msg && <div className="rounded-lg bg-teal-50 px-4 py-2 text-xs font-medium text-teal-800">{msg}</div>}

      {mode === 'notifications' && (
        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><Bell className="h-4 w-4 text-teal-700" /> Alerts & Notifications</h3>
            <button onClick={markAllRead} className="btn-secondary text-xs"><CheckCheck className="h-4 w-4" /> Mark All Read</button>
          </div>
          <div className="space-y-2">
            {notifications.map((n) => (
              <div key={n.id} className={`flex items-start justify-between rounded-lg border p-3 text-xs ${n.is_read ? 'border-slate-100 bg-white' : 'border-teal-200 bg-teal-50/50'}`}>
                <div>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">{n.category}</span>
                  <p className="mt-1 font-bold text-slate-900">{n.title}</p>
                  <p className="text-slate-600">{n.message}</p>
                </div>
                <span className="text-[11px] text-slate-400">{n.created_at}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'audit_logs' && (
        <div className="card overflow-x-auto">
          <div className="border-b border-slate-200 px-4 py-3 flex items-center gap-2 text-sm font-bold text-slate-800">
            <History className="h-4 w-4 text-teal-700" /> System Audit Logs
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="p-3">Time</th><th className="p-3">User</th><th className="p-3">Module</th><th className="p-3">Action</th><th className="p-3">Details</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="p-3 text-slate-500">{l.created_at}</td>
                  <td className="p-3 font-semibold">{l.username}</td>
                  <td className="p-3 uppercase">{l.module}</td>
                  <td className="p-3">{l.action}</td>
                  <td className="p-3 text-slate-600">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === 'backup' && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><Database className="h-4 w-4 text-teal-700" /> Database Backup & Restore</h3>
              <p className="text-xs text-slate-500">Create full JSON snapshots, download locally, or restore previous state.</p>
            </div>
            {hasPerm('backup', 'add') && (
              <button onClick={createBackup} className="btn-primary text-xs">Create Backup Now</button>
            )}
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr><th className="p-3">Backup Filename</th><th className="p-3">Created At</th><th className="p-3 text-right">Size</th><th className="p-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.map((b) => (
                <tr key={b.filename}>
                  <td className="p-3 font-mono font-semibold">{b.filename}</td>
                  <td className="p-3">{b.createdAt}</td>
                  <td className="p-3 text-right">{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                  <td className="p-3 text-right space-x-2">
                    <button onClick={() => downloadBackup(b.filename)} className="inline-flex items-center gap-1 text-teal-700 font-semibold hover:underline"><Download className="h-3.5 w-3.5" /> Download</button>
                    {hasPerm('backup', 'edit') && (
                      <button onClick={() => restoreBackup(b.filename)} className="inline-flex items-center gap-1 text-amber-700 font-semibold hover:underline"><RotateCcw className="h-3.5 w-3.5" /> Restore</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === 'settings' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={saveSettings} className="card p-5 space-y-3 text-xs">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><Settings className="h-4 w-4 text-teal-700" /> Store & Invoice Settings</h3>
            {[
              ['store_name', 'Store Name'],
              ['store_address', 'Store Address'],
              ['store_phone', 'Phone'],
              ['store_email', 'Email'],
              ['store_gstin', 'GSTIN'],
              ['drug_license_no', 'Drug License No'],
              ['invoice_prefix', 'Invoice Prefix'],
              ['currency_symbol', 'Currency Symbol'],
              ['near_expiry_days', 'Near Expiry Alert Days'],
              ['invoice_footer_note', 'Invoice Footer Note'],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="font-medium text-slate-600">{label}</label>
                <input className="input mt-1" value={settingsForm[key] || ''} onChange={(e) => setSettingsForm({ ...settingsForm, [key]: e.target.value })} />
              </div>
            ))}
            <button type="submit" className="btn-primary text-xs"><Save className="h-4 w-4" /> Save Settings</button>
          </form>

          <div className="space-y-4">
            <div className="card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-800">Store Branches</h3>
              {branches.map((br) => (
                <div key={br.id} className="rounded-lg border border-slate-200 p-3">
                  <p className="font-bold text-slate-900">{br.name} ({br.code})</p>
                  <p className="text-slate-500">{br.address} • {br.phone}</p>
                </div>
              ))}
              <form onSubmit={addBranch} className="space-y-2 border-t border-slate-200 pt-3">
                <p className="font-semibold text-slate-700">Add Branch</p>
                <div className="grid grid-cols-2 gap-2">
                  <input className="input" placeholder="Branch Name *" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} required />
                  <input className="input" placeholder="Code *" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} required />
                </div>
                <input className="input" placeholder="Address" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} />
                <button className="btn-secondary text-xs">Add Branch</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {mode === 'profile' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={saveProfile} className="card p-5 space-y-3 text-xs">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800"><User className="h-4 w-4 text-teal-700" /> My Profile</h3>
            <div><label className="text-slate-500">Username / Role</label><input className="input mt-1 bg-slate-50" value={`${user?.username} (${user?.role_name})`} disabled /></div>
            <div><label className="text-slate-500">Full Name</label><input className="input mt-1" value={profileForm.full_name} onChange={(e) => setProfileForm({ ...profileForm, full_name: e.target.value })} /></div>
            <div><label className="text-slate-500">Email</label><input className="input mt-1" value={profileForm.email} onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })} /></div>
            <div><label className="text-slate-500">Phone</label><input className="input mt-1" value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} /></div>
            <button className="btn-primary text-xs">Update Profile</button>
          </form>

          <div className="space-y-4">
            <form onSubmit={changePassword} className="card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-800">Change Password</h3>
              <input type="password" className="input" placeholder="Current password" value={pwForm.current_password} onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })} required />
              <input type="password" className="input" placeholder="New password (min 6 chars)" value={pwForm.new_password} onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })} required />
              <button className="btn-primary text-xs">Update Password</button>
            </form>
            <div className="card p-5 text-xs space-y-2">
              <h3 className="text-sm font-bold text-slate-800">Recent Login History</h3>
              {loginHistory.map((h, i) => (
                <div key={i} className="flex justify-between border-b border-slate-100 py-1">
                  <span>{h.action} — {h.details}</span>
                  <span className="text-slate-400">{h.created_at}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
