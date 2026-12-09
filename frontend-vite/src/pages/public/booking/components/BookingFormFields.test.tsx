import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BookingFormFields from './BookingFormFields';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'es' } }),
}));

const createDefaultProps = () => ({
  clientName: '',
  onSetClientName: vi.fn(),
  clientPhone: '',
  onSetClientPhone: vi.fn(),
  clientEmail: '',
  onSetClientEmail: vi.fn(),
  clientNotes: '',
  onSetClientNotes: vi.fn(),
  couponCode: '',
  onSetCouponCode: vi.fn(),
  couponDiscount: null,
  onSetCouponDiscount: vi.fn(),
  couponLoading: false,
  couponError: '',
  validateCoupon: vi.fn(),
  recurringEnabled: false,
  onSetRecurringEnabled: vi.fn(),
  recurringFrequency: 'weekly',
  onSetRecurringFrequency: vi.fn(),
  recurringCount: 4,
  onSetRecurringCount: vi.fn(),
});

describe('BookingFormFields', () => {
  it('uses the establishment country by default and stores phone numbers in international format', () => {
    const onSetClientPhone = vi.fn();
    const { container } = render(
      <BookingFormFields
        {...createDefaultProps()}
        onSetClientPhone={onSetClientPhone}
        businessPhone="099 123 456"
        tenantTimezone="America/Argentina/Buenos_Aires"
      />,
    );

    expect(screen.getByLabelText(/booking\.nameLabel/)).toBeRequired();
    const phone = screen.getByLabelText(/booking\.phoneLabel/);
    expect(phone).toBeRequired();
    expect(phone).toHaveAttribute('type', 'tel');
    expect(container.querySelector('.PhoneInputCountrySelect')).toHaveValue('AR');
    const countrySelect = container.querySelector('.PhoneInputCountrySelect');
    fireEvent.change(countrySelect!, { target: { value: 'BR' } });
    expect(countrySelect).toHaveValue('BR');
    fireEvent.change(phone, { target: { value: '+55 11 91234 5678' } });
    expect(onSetClientPhone).toHaveBeenLastCalledWith('+5511912345678');
    expect(screen.getByLabelText(/booking\.emailLabel/)).not.toBeRequired();
  });

  it.each(['099 123 456', '59899123456'])(
    'converts saved phone %s into international format',
    (savedPhone) => {
      const onSetClientPhone = vi.fn();
      const { container } = render(
        <BookingFormFields
          {...createDefaultProps()}
          clientPhone={savedPhone}
          onSetClientPhone={onSetClientPhone}
          tenantTimezone="America/Montevideo"
        />,
      );

      expect(container.querySelector('.PhoneInputCountrySelect')).toHaveValue('UY');
      expect(onSetClientPhone).toHaveBeenCalledWith('+59899123456');
      expect((screen.getByLabelText(/booking\.phoneLabel/) as HTMLInputElement).value).toContain('+598');
    },
  );

  it('prefers the establishment phone country when it conflicts with its timezone', () => {
    const { container } = render(
      <BookingFormFields
        {...createDefaultProps()}
        businessPhone="+598 99 123 456"
        tenantTimezone="America/Argentina/Buenos_Aires"
      />,
    );

    expect(container.querySelector('.PhoneInputCountrySelect')).toHaveValue('UY');
  });
});
