import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { api } from '../../api/client';

import PhoneInput from '../../components/PhoneInput';
import '../../styles/auth.css';

export default function StaffRegister() {
  const { t } = useTranslation();
  const location = useLocation();
  const queryPlan = new URLSearchParams(location.search).get('plan') || 'free';
  const initialPlan = ['free', 'basico', 'estandar', 'premium'].includes(queryPlan) ? queryPlan : 'free';
  
  const [form, setForm] = useState({ businessName: '', email: '', password: '', phone: '', address: '', category: 'peluqueria', plan: initialPlan, promoCode: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [trialDaysGranted, setTrialDaysGranted] = useState(15);
  const navigate = useNavigate();


  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handlePhoneChange = (value: string) => {
    setForm(prev => ({ ...prev, phone: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const result = await api.post<{ trialDays?: number }>('/api/staff/register', form);
      setTrialDaysGranted(result.trialDays || 15);
      setSuccess(true);
      setTimeout(() => navigate('/staff/login'), 2000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('staffRegister.registerError'));
    }
  };

  if (success) {
    return (
      <div className="auth-body">
        <div className="auth-card glass-panel">
          <h2 className="text-gradient">{t('staffRegister.successTitle')}</h2>
          <p className="auth-subtitle">{t('staffRegister.successSubtitle')}</p>
          <p className="auth-subtitle">{t('staffRegister.successTrialDuration', { days: trialDaysGranted })}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-body">
      <div className="auth-card glass-panel">
        <h2 className="text-gradient">{t('staffRegister.title')}</h2>

        {error && <div className="auth-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>{t('staffRegister.businessNameLabel')}</label>
            <input name="businessName" value={form.businessName} onChange={handleChange} className="glass-input" required placeholder={t('staffRegister.businessNamePlaceholder')} />
          </div>

          <div className="form-group">
            <label>{t('staffRegister.businessCategory')}</label>
            <select name="category" value={form.category} onChange={handleChange} className="glass-input appearance-auto cursor-pointer" required>
              <option value="peluqueria">{t('staffRegister.categoryBarber')}</option>
              <option value="cejas">{t('staffRegister.categoryEyebrows')}</option>
              <option value="uñas">{t('staffRegister.categoryNails')}</option>
              <option value="maquillaje">{t('staffRegister.categoryMakeup')}</option>
              <option value="facial">{t('staffRegister.categoryFacial')}</option>
              <option value="depilacion">{t('staffRegister.categoryDepilation')}</option>
              <option value="masajes">{t('staffRegister.categoryMassages')}</option>
            </select>
          </div>

          <div className="form-group">
            <label>{t('staffRegister.emailLabel')}</label>
            <input name="email" type="email" value={form.email} onChange={handleChange} className="glass-input" required placeholder={t('staffRegister.emailPlaceholder')} />
          </div>

          <div className="form-group">
            <label>{t('staffRegister.passwordLabel')}</label>
            <input name="password" type="password" value={form.password} onChange={handleChange} className="glass-input" required placeholder={t('staffRegister.passwordPlaceholder')} />
          </div>

          <div className="form-group">
            <label>{t('staffRegister.phoneLabel')}</label>
            <PhoneInput value={form.phone} onChange={handlePhoneChange} placeholder={t('staffRegister.phonePlaceholder')} className="glass-input" />
          </div>

          <div className="form-group">
            <label>{t('staffRegister.addressLabel')}</label>
            <input name="address" value={form.address} onChange={handleChange} className="glass-input" placeholder={t('staffRegister.addressPlaceholder')} />
          </div>

          <div className="form-group">
            <label>{t('staffRegister.promoCodeLabel')}</label>
            <input name="promoCode" value={form.promoCode} onChange={handleChange} className="glass-input" placeholder={t('staffRegister.promoCodePlaceholder')} autoCapitalize="characters" />
            <small>{t('staffRegister.trialDurationNote')}</small>
          </div>

          <div className="form-group" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 20, marginBottom: 20 }}>
            <input type="checkbox" id="acceptTerms" required style={{ marginTop: 3, cursor: 'pointer', accentColor: 'var(--primary)', width: 'auto', height: 'auto' }} />
            <label htmlFor="acceptTerms" style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--text-muted)', cursor: 'pointer', userSelect: 'none', fontWeight: 400, marginBottom: 0 }}>
              <Trans
                i18nKey="staffRegister.acceptTerms"
                components={{
                  terms: <Link to="/terms#terms" target="_blank" className="text-primary no-underline font-500" />,
                  privacy: <Link to="/terms#privacy" target="_blank" className="text-primary no-underline font-500" />,
                  cancellation: <Link to="/terms#cancellations" target="_blank" className="text-primary no-underline font-500" />,
                }}
              />
            </label>
          </div>

          <button type="submit" className="btn btn-primary w-full p-14 mt-10">{t('staffRegister.createButton')}</button>
        </form>

        <div className="auth-bottom-text">
          {t('staffRegister.hasAccount')} <Link to="/staff/login">{t('staffRegister.loginLink')}</Link>
        </div>
      </div>
    </div>
  );
}
