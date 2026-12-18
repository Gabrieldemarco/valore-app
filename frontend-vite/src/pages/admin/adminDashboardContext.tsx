import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';
import { useAuth } from '../../contexts/AuthContext';
import type { Tenant, Stats, TwilioConfig, PlanPrice } from './types';

interface AdminDashboardContextValue {
  stats: Stats | null;
  tenants: Tenant[];
  filtered: Tenant[];
  search: string;
  setSearch: (v: string) => void;
  twilioConfig: TwilioConfig;
  setTwilioConfig: React.Dispatch<React.SetStateAction<TwilioConfig>>;
  planPrices: PlanPrice[];
  setPlanPrices: React.Dispatch<React.SetStateAction<PlanPrice[]>>;
  loadData: () => void;
  toastMsg: string;
  toastType: 'success' | 'error';
  showToast: (msg: string, type?: 'success' | 'error') => void;
}

const AdminDashboardContext = createContext<AdminDashboardContextValue | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useAdminDashboard() {
  const ctx = useContext(AdminDashboardContext);
  if (!ctx) throw new Error('useAdminDashboard must be used within AdminDashboardProvider');
  return ctx;
}

export function AdminDashboardProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { superAdminToken } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [search, setSearch] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [twilioConfig, setTwilioConfig] = useState<TwilioConfig>({ account_sid: '', auth_token: '', from: '' });
  const [planPrices, setPlanPrices] = useState<PlanPrice[]>([]);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToastMsg(msg);
    setToastType(type);
    setTimeout(() => setToastMsg(''), 3500);
  }, []);

  const loadData = useCallback(async () => {
    const loadTenants = async () => {
      const firstPage = await api.getFresh<{ tenants: Tenant[]; totalPages: number }>(
        '/api/super-admin/tenants?page=1&limit=100',
        'superAdmin',
      );
      const allTenants = [...firstPage.tenants];

      for (let page = 2; page <= firstPage.totalPages; page += 1) {
        const result = await api.getFresh<{ tenants: Tenant[] }>(
          `/api/super-admin/tenants?page=${page}&limit=100`,
          'superAdmin',
        );
        allTenants.push(...result.tenants);
      }

      setTenants(allTenants);
    };
    const results = await Promise.allSettled([
      api.get<Stats>('/api/super-admin/stats/billing', 'superAdmin'),
      loadTenants(),
      api.get<{ config: Record<string, unknown> }>('/api/super-admin/config', 'superAdmin'),
      api.get<{ prices: PlanPrice[] }>('/api/super-admin/plan-prices', 'superAdmin'),
    ]);

    if (results[0].status === 'fulfilled') setStats(results[0].value);
    if (results[2].status === 'fulfilled' && results[2].value.config?.twilio) {
      setTwilioConfig(results[2].value.config.twilio as TwilioConfig);
    }
    if (results[3].status === 'fulfilled') setPlanPrices(results[3].value.prices || []);

    const errors = results
      .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
      .map(result => result.reason instanceof Error ? result.reason.message : t('adminDashboard.toastLoadError'));
    if (errors.length > 0) {
      showToast(`${t('adminDashboard.toastLoadError')}: ${errors.join('; ')}`, 'error');
    }
  }, [showToast, t]);

  useEffect(() => {
    // Data state is updated only after the API requests settle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (superAdminToken) void loadData();
  }, [loadData, superAdminToken]);

  const filtered = tenants.filter(t =>
    t.business_name.toLowerCase().includes(search.toLowerCase()) ||
    (t.notification_email || '').toLowerCase().includes(search.toLowerCase())
  );

  const value: AdminDashboardContextValue = {
    stats,
    tenants,
    filtered,
    search,
    setSearch,
     twilioConfig,
    setTwilioConfig,
    planPrices,
    setPlanPrices,
    loadData,
    toastMsg,
    toastType,
    showToast,
  };

  if (!superAdminToken) return <Navigate to="/admin/login" replace />;

  return (
    <AdminDashboardContext.Provider value={value}>
      {children}
    </AdminDashboardContext.Provider>
  );
}
