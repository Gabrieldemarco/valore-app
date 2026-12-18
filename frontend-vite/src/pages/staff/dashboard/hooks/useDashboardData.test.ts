import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearApiCache } from '../../../../api/client';
import type { DashboardDataParams } from './useDashboardData';
import { useDashboardData } from './useDashboardData';

const mockFetch = vi.fn();
globalThis.fetch = mockFetch;

const trialError = {
  ok: false,
  status: 403,
  json: async () => ({
    error: 'El período de prueba ha finalizado.',
    code: 'TRIAL_EXPIRED',
  }),
};

const genericError = {
  ok: false,
  status: 500,
  json: async () => ({ error: 'Server error' }),
};

function createParams(addToast: DashboardDataParams['addToast']): DashboardDataParams {
  const setter = vi.fn();
  return {
    filterStatus: '',
    filterDate: '2026-12-17',
    filterMode: 'day',
    selectedStaff: '',
    page: 1,
    analyticsDateRange: '6m',
    activeTab: 'list',
    addToast,
    t: (key) => key,
    setSettings: setter,
    setOpeningHours: setter,
    setPlan: setter,
    setAppointments: setter,
    setInvoices: setter,
    setStaffList: setter,
    setServicesList: setter,
    setCategories: setter,
    setClientsList: setter,
    setProductsList: setter,
    setCalendarStatus: setter,
    setSmtpStatus: setter,
    setBlockedDates: setter,
    setTotalPages: setter,
    setTotalAppointments: setter,
    setLoading: setter,
    setAnalyticsSummary: setter,
    setRevenueByMonth: setter,
    setTopServices: setter,
    setRevenueByStaff: setter,
    setAnalyticsLoading: setter,
    setAnalyticsError: setter,
    setActiveTab: setter,
  };
}

function setupDashboardFetch(errorResponse: typeof trialError | typeof genericError) {
  const failedPaths = [
    '/api/appointments?',
    '/api/tenant/services',
    '/api/tenant/clients',
    '/api/tenant/products',
  ];
  mockFetch.mockImplementation((input: string | URL) => {
    const url = String(input);
    if (url === '/api/tenant/plan') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ tenant: { features: ['pos_basic'] } }),
      });
    }
    if (url === '/api/tenant/invoices') {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ invoices: [] }) });
    }
    if (url === '/api/tenant/staff') {
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ staff: [] }) });
    }
    if (failedPaths.some((path) => url.startsWith(path))) {
      return Promise.resolve(errorResponse);
    }
    return Promise.resolve(errorResponse);
  });
}

async function waitForLoadFailures() {
  await waitFor(() => {
    const failedRequests = mockFetch.mock.calls.filter(([input]) => {
      const url = String(input);
      return url.startsWith('/api/appointments?')
        || url === '/api/tenant/services'
        || url === '/api/tenant/clients'
        || url === '/api/tenant/products';
    });
    expect(failedRequests).toHaveLength(4);
  });
}

beforeEach(() => {
  mockFetch.mockReset();
  localStorage.clear();
  localStorage.setItem('staffToken', 'test-token');
  clearApiCache();
});

describe('useDashboardData trial expiry notifications', () => {
  it('shows one expiry notification instead of one error per failed dashboard request', async () => {
    setupDashboardFetch(trialError);
    const addToast = vi.fn();

    renderHook(() => useDashboardData(createParams(addToast)));
    await waitForLoadFailures();
    await waitFor(() => expect(addToast).toHaveBeenCalledTimes(1));

    expect(addToast).toHaveBeenCalledWith('staffDashboard.toastTrialExpired', 'error');
  });

  it('keeps resource-specific notifications for unrelated load failures', async () => {
    setupDashboardFetch(genericError);
    const addToast = vi.fn();

    renderHook(() => useDashboardData(createParams(addToast)));
    await waitForLoadFailures();
    await waitFor(() => expect(addToast).toHaveBeenCalledTimes(4));

    expect(addToast).toHaveBeenCalledWith('staffDashboard.toastLoadAppointmentsError', 'error');
    expect(addToast).toHaveBeenCalledWith('staffDashboard.toastLoadServicesError', 'error');
    expect(addToast).toHaveBeenCalledWith('staffDashboard.toastLoadClientsError', 'error');
    expect(addToast).toHaveBeenCalledWith('staffDashboard.toastProductLoadError', 'error');
  });
});
