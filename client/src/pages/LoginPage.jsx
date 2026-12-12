import React, { useState } from 'react';
import { Activity, Lock, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_ACCOUNTS = [
  { username: 'admin', label: 'Admin Panel', role: 'Full Store Control' },
  { username: 'manager', label: 'Manager', role: 'Operations & Approvals' },
  { username: 'cashier', label: 'Cashier', role: 'POS Billing & Payments' },
  { username: 'inventory', label: 'Inventory Mgr', role: 'Batches, Purchases & Expiry' },
  { username: 'accountant', label: 'Accountant', role: 'Finance, GST & Reports' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('password123');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (uname) => {
    setUsername(uname);
    setPassword('password123');
    setError('');
    setBusy(true);
    try {
      await login(uname, 'password123');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 p-4">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid-cols-2">
        <div className="flex flex-col justify-between bg-teal-800 p-8 text-white">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <Activity className="h-6 w-6 text-teal-200" />
              </div>
              <div>
                <h1 className="text-xl font-bold">MedCare Pharmacy</h1>
                <p className="text-xs text-teal-200">Medical Store Management & POS Billing</p>
              </div>
            </div>
            <ul className="mt-8 space-y-3 text-sm text-teal-100">
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal-300" /> Batch & expiry-controlled POS billing</li>
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal-300" /> Separate Admin & Employee RBAC panels</li>
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal-300" /> GST tax invoices, returns & party ledgers</li>
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal-300" /> 30/60/90 day expiry alerts & audit trail</li>
            </ul>
          </div>
          <p className="mt-8 text-xs text-teal-200/80">
            Default demo password for all accounts: <code className="rounded bg-black/25 px-1.5 py-0.5 font-mono">password123</code>
          </p>
        </div>

        <div className="p-8">
          <h2 className="text-xl font-bold text-slate-900">Sign in to your account</h2>
          <p className="mt-1 text-sm text-slate-500">Enter your credentials or pick a demo role below.</p>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Username or Email</label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input className="input pl-9" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input type="password" className="input pl-9" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
              {busy ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-5">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Quick Role Switch (Demo)</p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  disabled={busy}
                  onClick={() => quickLogin(acc.username)}
                  className="rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-teal-500 hover:bg-teal-50/50 transition"
                >
                  <div className="text-xs font-semibold text-slate-800">{acc.label}</div>
                  <div className="text-[11px] text-slate-500">{acc.role}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
