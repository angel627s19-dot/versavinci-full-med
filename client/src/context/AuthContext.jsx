import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState({ store_name: 'MedCare Pharmacy', currency_symbol: '₹' });
  const [loading, setLoading] = useState(true);

  const loadSettings = async () => {
    try {
      const res = await api('/api/system/settings');
      setSettings(res.settings || {});
    } catch {
      // ignore if unauthenticated
    }
  };

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        return loadSettings();
      })
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (username, password) => {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    setToken(res.token);
    setUser(res.user);
    await loadSettings();
    return res.user;
  };

  const logout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setToken(null);
    setUser(null);
  };

  const hasPerm = (moduleKey, actionKey = 'view') => {
    if (!user) return false;
    if (user.role_name === 'Admin' || user.role_name === 'Super Admin') return true;
    return Boolean(user.permissions?.[moduleKey]?.[actionKey]);
  };

  const isAdminPanel = user?.panel_type === 'admin' || user?.panel_type === 'super_admin';

  return (
    <AuthContext.Provider value={{ user, setUser, settings, setSettings, loadSettings, loading, login, logout, hasPerm, isAdminPanel }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
