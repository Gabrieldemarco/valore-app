import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { api, clearApiCache } from '../../../../api/client';
import { parseLocalDateTime } from '../../../../utils/dateTime';
import { useDashboard } from '../dashboardContext';

export function useAppointmentCRUD() {
  const { t } = useTranslation();
  const {
    addToast,
    loadAppointments,
    loadClients,
    setFilterDate,
    setFilterMode,
    setFilterStatus,
    setFilterPhone,
    setSelectedStaff,
    setPage,
  } = useDashboard();

  const updateAppointmentStatus = useCallback(async (id: number, status: string) => {
    const labels: Record<string, string> = {
      completed: t('staffDashboard.actionComplete'),
      cancelled: t('staffDashboard.actionCancel'),
      confirmed: t('staffDashboard.actionConfirm'),
      'no-show': t('staffDashboard.actionNoShow'),
    };
    if (!confirm(t('staffDashboard.confirmStatusUpdate', { action: labels[status] || status }))) return false;
    try {
      await api.put(`/api/appointments/${id}/status`, { status });
      addToast(t('staffDashboard.toastStatusUpdated'), 'success');
      loadAppointments();
      try { new BroadcastChannel('dashboard-sync').postMessage('reload'); } catch { /* broadcast not supported */ }
      return true;
    } catch {
      addToast(t('staffDashboard.toastUpdateError'), 'error');
      return false;
    }
  }, [addToast, t, loadAppointments]);

  const saveNewAppointment = useCallback(async (form: {
    clientName: string; clientPhone: string; clientEmail: string;
    serviceId: string; selectedServices?: number[]; staffId: string; appointmentDate: string;
    appointmentTime: string; appointmentDateTime?: string; notes: string;
  }) => {
    if (!form.clientName || !form.clientPhone || (!form.serviceId && (!form.selectedServices || form.selectedServices.length === 0)) || !form.appointmentDate || !form.appointmentTime) {
      addToast(t('staffDashboard.toastSaveNewApptValidation'), 'error');
      return false;
    }
    const apptDate = form.appointmentDateTime
      ? new Date(form.appointmentDateTime)
      : parseLocalDateTime(form.appointmentDate, form.appointmentTime);
    if (Number.isNaN(apptDate.getTime())) {
      addToast(t('staffDashboard.toastSaveNewApptValidation'), 'error');
      return false;
    }
    if (apptDate <= new Date()) {
      addToast(t('staffDashboard.toastSaveNewApptFuture'), 'error');
      return false;
    }
    try {
      const appointmentDate = apptDate.toISOString();
       const body: Record<string, unknown> = {
         clientName: form.clientName,
         clientPhone: form.clientPhone,
         serviceId: parseInt(form.serviceId, 10),
         appointmentDate,
       };
      if (form.selectedServices && form.selectedServices.length > 1) {
        body.serviceIds = form.selectedServices;
      }
      if (form.clientEmail) body.clientEmail = form.clientEmail;
      if (form.staffId) body.staffId = parseInt(form.staffId, 10);
      if (form.notes) body.notes = form.notes;
      await api.post('/api/appointments', body);
      clearApiCache();
      addToast(t('staffDashboard.toastAppointmentCreated'), 'success');
      setPage(1);
      setFilterMode('day');
      setFilterStatus('');
      setFilterPhone('');
      setFilterDate(form.appointmentDate);
      setSelectedStaff(form.staffId ? parseInt(form.staffId, 10) : '');
      loadAppointments();
      loadClients();
      try { new BroadcastChannel('dashboard-sync').postMessage('reload'); } catch { /* broadcast not supported */ }
      return true;
    } catch (err) {
      addToast(err instanceof Error ? err.message : t('staffDashboard.toastCreateAppointmentError'), 'error');
      return false;
    }
  }, [
    addToast,
    t,
    loadAppointments,
    loadClients,
    setFilterDate,
    setFilterMode,
    setFilterStatus,
    setFilterPhone,
    setSelectedStaff,
    setPage,
  ]);

  const addBlockedDate = useCallback(async (date: string, reason: string) => {
    if (!date) return false;
    try {
      await api.post('/api/tenant/blocked-dates', { date, reason });
      addToast(t('staffDashboard.toastBlockedDateAdded'), 'success');
      return true;
    } catch {
      addToast(t('staffDashboard.toastBlockedDateError'), 'error');
      return false;
    }
  }, [addToast, t]);

  const deleteBlockedDate = useCallback(async (id: number) => {
    try {
      await api.delete(`/api/tenant/blocked-dates/${id}`);
      addToast(t('staffDashboard.toastBlockedDateDeleted'), 'success');
      return true;
    } catch {
      addToast(t('staffDashboard.toastBlockedDateError'), 'error');
      return false;
    }
  }, [addToast, t]);

  return { updateAppointmentStatus, saveNewAppointment, addBlockedDate, deleteBlockedDate };
}
