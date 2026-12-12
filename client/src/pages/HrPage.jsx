import React, { useEffect, useState } from 'react';
import { Check, Plus, Shield } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Modal from '../components/Modal.jsx';

export default function HrPage({ initialTab = 'employees' }) {
  const { hasPerm, settings, isAdminPanel } = useAuth();
  const cur = settings.currency_symbol || '₹';
  const [tab, setTab] = useState(initialTab);
  const [employees, setEmployees] = useState([]);
  const [rolesData, setRolesData] = useState({ roles: [], permissions: [], rolePermissions: [] });
  const [attendance, setAttendance] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [empModal, setEmpModal] = useState(false);
  const [empForm, setEmpForm] = useState({ username: '', full_name: '', email: '', phone: '', password: 'password123', role_id: '', designation: '', basic_salary: 20000, allowances: 2000 });
  const [salForm, setSalForm] = useState({ employee_id: '', salary_month: new Date().toISOString().slice(0, 7), bonus: 0, deductions: 0 });
  const [leaveReason, setLeaveReason] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = async () => {
    const reqs = [
      hasPerm('employees', 'view') ? api('/api/hr/employees') : Promise.resolve({ employees: [] }),
      hasPerm('employees', 'view') ? api('/api/hr/roles') : Promise.resolve({ roles: [], permissions: [], rolePermissions: [] }),
      hasPerm('attendance', 'view') ? api('/api/hr/attendance') : Promise.resolve({ attendance: [] }),
      hasPerm('salary', 'view') ? api('/api/hr/salary') : Promise.resolve({ salaries: [] }),
    ];
    const [eRes, rRes, aRes, sRes] = await Promise.all(reqs);
    setEmployees(eRes.employees || []);
    setRolesData(rRes);
    if (!selectedRoleId && rRes.roles?.length) {
      const firstEmp = rRes.roles.find((r) => r.panel_type === 'employee') || rRes.roles[0];
      setSelectedRoleId(String(firstEmp.id));
    }
    setAttendance(aRes.attendance || []);
    setSalaries(sRes.salaries || []);
  };

  useEffect(() => {
    load().catch((e) => setMsg(e.message));
  }, []);

  const addEmployee = async (e) => {
    e.preventDefault();
    await api('/api/hr/employees', { method: 'POST', body: empForm });
    setEmpModal(false);
    setMsg('Employee created');
    load();
  };

  const toggleRolePerm = async (permId) => {
    const rId = Number(selectedRoleId);
    const current = rolesData.rolePermissions.filter((rp) => rp.role_id === rId && rp.allowed).map((rp) => rp.permission_id);
    const next = current.includes(permId) ? current.filter((id) => id !== permId) : [...current, permId];
    await api(`/api/hr/roles/${rId}/permissions`, { method: 'PUT', body: { permissionIds: next } });
    setMsg('Role permissions updated');
    load();
  };

  const markAttendance = async (mode, status = 'present') => {
    await api('/api/hr/attendance/mark', { method: 'POST', body: { mode, status, leave_reason: leaveReason } });
    setLeaveReason('');
    setMsg(`Attendance updated (${mode || status})`);
    load();
  };

  const decideLeave = async (id, decision) => {
    await api(`/api/hr/attendance/${id}/leave-decision`, { method: 'POST', body: { decision } });
    load();
  };

  const paySalary = async (e) => {
    e.preventDefault();
    await api('/api/hr/salary', { method: 'POST', body: salForm });
    setMsg('Salary recorded');
    load();
  };

  const groupedPerms = rolesData.permissions.reduce((acc, p) => {
    if (!acc[p.module_key]) acc[p.module_key] = [];
    acc[p.module_key].push(p);
    return acc;
  }, {});
  const activeRolePerms = new Set(rolesData.rolePermissions.filter((rp) => rp.role_id === Number(selectedRoleId) && rp.allowed).map((rp) => rp.permission_id));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {hasPerm('employees', 'view') && (
            <button onClick={() => setTab('employees')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'employees' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Employees
            </button>
          )}
          {isAdminPanel && (
            <button onClick={() => setTab('permissions')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'permissions' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Role Permission Matrix
            </button>
          )}
          {hasPerm('attendance', 'view') && (
            <button onClick={() => setTab('attendance')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'attendance' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Attendance & Leave
            </button>
          )}
          {hasPerm('salary', 'view') && (
            <button onClick={() => setTab('salary')} className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${tab === 'salary' ? 'bg-teal-700 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>
              Salary Management
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {msg && <span className="rounded bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{msg}</span>}
          {tab === 'employees' && hasPerm('employees', 'add') && (
            <button onClick={() => setEmpModal(true)} className="btn-primary text-xs"><Plus className="h-4 w-4" /> Add Employee</button>
          )}
        </div>
      </div>

      {tab === 'employees' && (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th><th className="px-4 py-3">Name & Username</th><th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Contact</th><th className="px-4 py-3 text-right">Sales</th><th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{e.employee_code}</td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{e.full_name}</div>
                    <div className="text-[11px] text-slate-400">@{e.username} • {e.designation}</div>
                  </td>
                  <td className="px-4 py-3">{e.role_name}</td>
                  <td className="px-4 py-3">{e.phone} • {e.email}</td>
                  <td className="px-4 py-3 text-right font-semibold">{cur}{Number(e.total_sales || 0).toFixed(2)}</td>
                  <td className="px-4 py-3 uppercase">{e.is_active ? 'Active' : 'Inactive'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'permissions' && isAdminPanel && (
        <div className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Shield className="h-4 w-4 text-teal-700" /> Configure Role Permissions
            </div>
            <select className="input w-64 text-xs" value={selectedRoleId} onChange={(e) => setSelectedRoleId(e.target.value)}>
              {rolesData.roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.panel_type})</option>)}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-200">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="p-2.5">Module</th>
                  {['view', 'add', 'edit', 'delete', 'approve', 'print', 'export'].map((a) => (
                    <th key={a} className="p-2.5 text-center capitalize">{a}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Object.entries(groupedPerms).map(([mod, perms]) => (
                  <tr key={mod}>
                    <td className="p-2.5 font-semibold capitalize">{mod.replace('_', ' ')}</td>
                    {['view', 'add', 'edit', 'delete', 'approve', 'print', 'export'].map((act) => {
                      const p = perms.find((x) => x.action_key === act);
                      return (
                        <td key={act} className="p-2.5 text-center">
                          {p && (
                            <input
                              type="checkbox"
                              checked={activeRolePerms.has(p.id)}
                              onChange={() => toggleRolePerm(p.id)}
                              className="h-4 w-4 accent-teal-700 cursor-pointer"
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button onClick={() => markAttendance('check_in', 'present')} className="btn-primary text-xs">Check In (Present)</button>
              <button onClick={() => markAttendance('check_out')} className="btn-secondary text-xs">Check Out</button>
            </div>
            <div className="flex items-center gap-2">
              <input className="input w-56 text-xs" placeholder="Leave reason..." value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} />
              <button onClick={() => markAttendance('leave', 'leave')} className="btn-secondary text-xs">Apply Leave</button>
            </div>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">In / Out</th><th className="px-4 py-3">Leave Status</th><th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">{a.att_date}</td>
                    <td className="px-4 py-3 font-semibold">{a.full_name} ({a.employee_code})</td>
                    <td className="px-4 py-3 uppercase">{a.status}</td>
                    <td className="px-4 py-3">{a.check_in || '—'} / {a.check_out || '—'}</td>
                    <td className="px-4 py-3 capitalize">{a.leave_approval_status} {a.leave_reason ? `(${a.leave_reason})` : ''}</td>
                    <td className="px-4 py-3 text-right space-x-1">
                      {a.leave_approval_status === 'pending' && hasPerm('attendance', 'approve') && (
                        <>
                          <button onClick={() => decideLeave(a.id, 'approved')} className="btn-primary py-1 px-2 text-[11px]"><Check className="h-3 w-3" /> Approve</button>
                          <button onClick={() => decideLeave(a.id, 'rejected')} className="btn-danger py-1 px-2 text-[11px]">Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'salary' && (
        <div className="grid gap-6 lg:grid-cols-3">
          {hasPerm('salary', 'add') && (
            <form onSubmit={paySalary} className="card p-5 space-y-3 h-fit text-xs">
              <h3 className="text-sm font-bold text-slate-800">Process Monthly Salary</h3>
              <select className="input" value={salForm.employee_id} onChange={(e) => setSalForm({ ...salForm, employee_id: e.target.value })} required>
                <option value="">Select Employee...</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>)}
              </select>
              <input type="month" className="input" value={salForm.salary_month} onChange={(e) => setSalForm({ ...salForm, salary_month: e.target.value })} required />
              <input type="number" className="input" placeholder="Bonus" value={salForm.bonus} onChange={(e) => setSalForm({ ...salForm, bonus: e.target.value })} />
              <input type="number" className="input" placeholder="Deductions" value={salForm.deductions} onChange={(e) => setSalForm({ ...salForm, deductions: e.target.value })} />
              <button className="btn-primary w-full text-xs">Record Salary Payment</button>
            </form>
          )}
          <div className="card overflow-x-auto lg:col-span-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr><th className="px-4 py-3">Month</th><th className="px-4 py-3">Employee</th><th className="px-4 py-3 text-right">Basic + Allow</th><th className="px-4 py-3 text-right">Net Salary</th><th className="px-4 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salaries.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-mono">{s.salary_month}</td>
                    <td className="px-4 py-3 font-semibold">{s.full_name}</td>
                    <td className="px-4 py-3 text-right">{cur}{Number(s.basic_salary + s.allowances).toFixed(2)}</td>
                    <td className="px-4 py-3 text-right font-bold text-teal-700">{cur}{Number(s.net_salary).toFixed(2)}</td>
                    <td className="px-4 py-3 uppercase">{s.payment_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={empModal} onClose={() => setEmpModal(false)} title="Add Employee">
        <form onSubmit={addEmployee} className="grid gap-3 sm:grid-cols-2 text-xs">
          <input className="input" placeholder="Username *" value={empForm.username} onChange={(e) => setEmpForm({ ...empForm, username: e.target.value })} required />
          <input className="input" placeholder="Full Name *" value={empForm.full_name} onChange={(e) => setEmpForm({ ...empForm, full_name: e.target.value })} required />
          <select className="input" value={empForm.role_id} onChange={(e) => setEmpForm({ ...empForm, role_id: e.target.value })} required>
            <option value="">Select Role...</option>
            {rolesData.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <input className="input" placeholder="Designation" value={empForm.designation} onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })} />
          <input className="input" placeholder="Phone" value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} />
          <input className="input" placeholder="Email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} />
          <input type="number" className="input" placeholder="Basic Salary" value={empForm.basic_salary} onChange={(e) => setEmpForm({ ...empForm, basic_salary: e.target.value })} />
          <input type="password" className="input" placeholder="Password *" value={empForm.password} onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })} required />
          <div className="sm:col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setEmpModal(false)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" className="btn-primary text-xs">Create Employee</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
