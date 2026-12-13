import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Mock } from 'vitest';
import { api, clearApiCache } from '../../../../api/client';
import { useDashboard } from '../dashboardContext';
import { useAppointmentCRUD } from './useAppointmentCRUD';

vi.mock('../../../../api/client', () => ({
  api: { post: vi.fn(), put: vi.fn(), delete: vi.fn(), get: vi.fn() },
  clearApiCache: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../dashboardContext', () => ({
  useDashboard: vi.fn(),
}));

function Harness() {
  const { saveNewAppointment } = useAppointmentCRUD();
  return (
    <button onClick={() => void saveNewAppointment({
      clientName: 'Maria Perez',
      clientPhone: '+59899123456',
      clientEmail: 'maria@test.com',
      serviceId: '1',
      staffId: '2',
      appointmentDate: '2099-06-15',
      appointmentTime: '10:00',
      notes: '',
    })}>
      create
    </button>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  (useDashboard as Mock).mockReturnValue({
    addToast: vi.fn(),
    loadAppointments: vi.fn(),
    loadClients: vi.fn(),
    setFilterDate: vi.fn(),
    setFilterMode: vi.fn(),
    setFilterStatus: vi.fn(),
    setFilterPhone: vi.fn(),
    setSelectedStaff: vi.fn(),
    setPage: vi.fn(),
  });
});

describe('useAppointmentCRUD', () => {
  test('created appointment is revealed in dashboard filters', async () => {
    (api.post as Mock).mockResolvedValue({ appointment: { id: 1 } });
    const dashboard = (useDashboard as Mock).mock.results[0]?.value;
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByText('create'));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/appointments', expect.objectContaining({
      staffId: 2,
      appointmentDate: expect.any(String),
    })));

    const context = (useDashboard as Mock).mock.results.at(-1)?.value || dashboard;
    expect(context.setPage).toHaveBeenCalledWith(1);
    expect(context.setFilterMode).toHaveBeenCalledWith('day');
    expect(context.setFilterStatus).toHaveBeenCalledWith('');
    expect(context.setFilterPhone).toHaveBeenCalledWith('');
    expect(context.setFilterDate).toHaveBeenCalledWith('2099-06-15');
    expect(context.setSelectedStaff).toHaveBeenCalledWith(2);
    expect(clearApiCache).toHaveBeenCalled();
  });
});
