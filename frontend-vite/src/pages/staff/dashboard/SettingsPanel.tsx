import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Mail, Send, AlertTriangle, ShieldCheck, ExternalLink, RefreshCw } from 'lucide-react';
import { useDashboard } from './dashboardContext';
import { useDashboardCRUD } from './useDashboardCRUD';
import { useAuth } from '../../../contexts/AuthContext';
import { api } from '../../../api/client';
import PhoneInput from '../../../components/PhoneInput';
import LocationPickerModal from './modals/LocationPickerModal';
import ReviewsManagement from './ReviewsManagement';
import StaffEmailSettings from './StaffEmailSettings';

export default function SettingsPanel() {
  const { t, i18n } = useTranslation();
  const {
    settings, setSettings,
    openingHours, setOpeningHours,
    blockedDates, setBlockedDates,
    calendarStatus,
    smtpStatus, loadSmtpStatus,
    addToast,
  } = useDashboard();
  const { staffToken } = useAuth();
  const { saveSettings, addBlockedDate, deleteBlockedDate } = useDashboardCRUD();

  const [newBlockedDate, setNewBlockedDate] = useState({ date: '', reason: '' });
  const [calendarSyncing, setCalendarSyncing] = useState(false);
  const [smtpDisconnecting, setSmtpDisconnecting] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerInitial, setPickerInitial] = useState<{ lat: number; lng: number } | null>(null);

  const handleTestEmail = async (overrideTarget?: string) => {
    const target = (overrideTarget || settings.notification_email || settings.smtp_email || '').trim();
    if (!target) {
      addToast(t('staffDashboard.smtpTestNoEmail', 'Por favor ingresa un correo de destino para la prueba.'), 'error');
      return;
    }
    setTestingSmtp(true);
    try {
      const res = await api.post<{ success: boolean; message: string }>('/api/smtp/test', {
        to: target,
        smtp_email: settings.smtp_email,
        smtp_password: settings.smtp_password,
      });
      addToast(res.message || t('staffDashboard.smtpTestSuccess', '¡Correo de prueba enviado con éxito! Revisa tu bandeja de entrada.'), 'success');
    } catch (err: any) {
      addToast(err?.message || t('staffDashboard.smtpTestError', 'Error al enviar el correo de prueba. Verifica tu configuración.'), 'error');
    } finally {
      setTestingSmtp(false);
    }
  };

  const reverseGeocode = useCallback(async (latitude: number, longitude: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=${i18n.language}`
      );
      const data = await res.json();
      const a = data.address || {};
      const street = [a.road, a.house_number].filter(Boolean).join(' ');
      const area = a.suburb || a.neighbourhood || a.borough || '';
      const city = a.city || a.town || a.village || a.municipality || a.county || '';
      const country = a.country || '';
      const full = [street, area, city, country].filter(Boolean).join(', ');
      setSettings(p => ({ ...p, lat: latitude, lng: longitude, business_address: full || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` }));
    } catch {
      setSettings(p => ({ ...p, lat: latitude, lng: longitude, business_address: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` }));
    }
    setLocating(false);
  }, [i18n.language, setSettings]);

  const useMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      alert(t('publicIndex.locationNotSupported'));
      return;
    }
    setLocating(true);
    let watchId: number | null = null;
    let best: { lat: number; lng: number; accuracy: number } | null = null;
    let done = false;
    const settle = (lat: number, lng: number) => {
      if (done) return;
      done = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      setLocating(false);
      setPickerInitial({ lat, lng });
      setPickerOpen(true);
    };
    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (!best || accuracy < best.accuracy) best = { lat: latitude, lng: longitude, accuracy };
        if (accuracy <= 25) settle(latitude, longitude);
      },
      () => {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        setLocating(false);
        if (best) {
          setPickerInitial(best);
          setPickerOpen(true);
        } else {
          alert(t('publicIndex.locationError'));
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
    window.setTimeout(() => {
      if (best) settle(best.lat, best.lng);
      else if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        setLocating(false);
        alert(t('publicIndex.locationError'));
      }
    }, 12000);
  }, [t]);

  const openMap = useCallback(() => {
    const has = typeof settings.lat === 'number' && typeof settings.lng === 'number';
    setPickerInitial(has ? { lat: settings.lat as number, lng: settings.lng as number } : null);
    setPickerOpen(true);
  }, [settings.lat, settings.lng]);

  const handleConfirmLocation = useCallback((lat: number, lng: number) => {
    setPickerOpen(false);
    reverseGeocode(lat, lng);
  }, [reverseGeocode]);

  const handleSave = async () => {
    await saveSettings(settings as unknown as Record<string, unknown>, openingHours as unknown as Record<string, unknown>);
  };

  const handleAddBlockedDate = async () => {
    const ok = await addBlockedDate(newBlockedDate.date, newBlockedDate.reason);
    if (ok) {
      const data = await api.get<{ blockedDates: { id: number; date: string; reason: string }[] }>('/api/tenant/blocked-dates');
      setBlockedDates(data.blockedDates);
      setNewBlockedDate({ date: '', reason: '' });
    }
  };

  const handleDeleteBlockedDate = async (id: number) => {
    const ok = await deleteBlockedDate(id);
    if (ok) setBlockedDates(prev => prev.filter(bd => bd.id !== id));
  };

  return (
    <div className="dash-container">
      <div className="glass-panel p-32 block mb-32">
        <div className="dash-panel-header">
          <h3 className="text-gradient">{t('staffDashboard.settingsTitle')}</h3>
          <button onClick={() => {}} className="dash-close-btn">✕</button>
        </div>
        <form className="dash-form-grid" onSubmit={e => { e.preventDefault(); handleSave(); }}>
          <div className="dash-form-group">
            <label>{t('staffDashboard.businessNameLabel')}</label>
            <input type="text" className="glass-input" value={settings.business_name} onChange={e => setSettings(p => ({ ...p, business_name: e.target.value }))} placeholder={t('staffDashboard.businessNamePlaceholder')} />
          </div>
          <div className="dash-form-group">
            <label>{t('staffDashboard.addressLabel')}</label>
            <div className="flex flex-gap-8">
              <input type="text" className="glass-input flex-1" value={settings.business_address} onChange={e => setSettings(p => ({ ...p, business_address: e.target.value }))} placeholder={t('staffDashboard.addressPlaceholder')} />
              <button type="button" className="dash-btn btn btn-secondary fs-13 nowrap" onClick={useMyLocation} disabled={locating}>
                <MapPin size={14} className="mr-8 vertical-align-middle" />{locating ? t('staffDashboard.locationLoading') : t('publicIndex.useMyLocation')}
              </button>
              <button type="button" className="dash-btn btn btn-secondary fs-13 nowrap" onClick={openMap}>
                {t('staffDashboard.openMapLabel')}
              </button>
            </div>
          </div>
          {/* Recepción de Alertas del Negocio */}
          <div className="dash-form-group">
            <label>{t('staffDashboard.notificationEmailLabel', 'Email para recibir alertas')}</label>
            <input type="email" className="glass-input" value={settings.notification_email} onChange={e => setSettings(p => ({ ...p, notification_email: e.target.value }))} placeholder={t('staffDashboard.notificationEmailPlaceholder')} />
            <small>{t('staffDashboard.notificationEmailHint', 'Aquí recibirás notificaciones de nuevos turnos')}</small>
          </div>
          <div className="dash-form-group">
            <label>{t('staffDashboard.contactWhatsAppLabel', 'WhatsApp de contacto')}</label>
            <PhoneInput value={settings.business_phone} onChange={v => setSettings(p => ({ ...p, business_phone: v }))} placeholder={t('staffDashboard.contactWhatsAppPlaceholder')} className="glass-input" />
            <small>{t('staffDashboard.contactWhatsAppHint', 'Número que verán los clientes y para alertas')}</small>
          </div>

          <StaffEmailSettings />

          {/* Email / SMTP - Remitente del negocio */}
          <div className="section-divider full-width">
            <div className="dash-form-section" style={{ background: 'rgba(255, 255, 255, 0.03)', borderColor: 'var(--glass-border)', padding: '24px' }}>
              <div className="flex-between items-center mb-16 flex-wrap flex-gap-12" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <h4 style={{ margin: 0, fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)' }}>
                    <Mail size={20} className="text-primary" />
                    {t('staffDashboard.smtpSectionTitle', 'Correo Emisor para Clientes y Notificaciones')}
                  </h4>
                  <p className="text-muted mt-4 mb-0 fs-13" style={{ maxWidth: '680px', lineHeight: 1.5 }}>
                    {t('staffDashboard.smtpSectionDesc', 'Cada establecimiento y profesional debe configurar su propio correo para comunicarse con sus clientes. Así las confirmaciones y recordatorios saldrán con el nombre de tu negocio, con tu propia dirección y evitando límites compartidos o filtros de spam.')}
                  </p>
                </div>

                {/* Badge de estado actual */}
                <div>
                  {smtpStatus.connected ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '20px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)', fontSize: '13px', fontWeight: 600 }}>
                      <span className="connected-dot" style={{ margin: 0, background: '#10b981' }}></span>
                      {t('staffDashboard.smtpStatusGoogle', 'Google OAuth Conectado')} ({smtpStatus.google_email})
                    </span>
                  ) : (settings.smtp_email && (settings.smtp_password || settings.smtp_password_set)) ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '20px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)', fontSize: '13px', fontWeight: 600 }}>
                      <span className="connected-dot" style={{ margin: 0, background: '#10b981' }}></span>
                      {t('staffDashboard.smtpStatusManual', 'SMTP Manual Configurado')} ({settings.smtp_email})
                    </span>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '20px', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.3)', fontSize: '13px', fontWeight: 600 }}>
                      <AlertTriangle size={14} />
                      {t('staffDashboard.smtpStatusDefault', 'Sin configurar (usando servidor compartido de Velsoie)')}
                    </span>
                  )}
                </div>
              </div>

              {/* Opciones de configuración: Google OAuth vs Configuración Manual */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginTop: '16px' }}>

                {/* Opción 1: Conectar con Google (Recomendado) */}
                <div style={{
                  padding: '20px',
                  borderRadius: '12px',
                  background: smtpStatus.connected ? 'rgba(99, 102, 241, 0.08)' : 'rgba(255, 255, 255, 0.02)',
                  border: `1px solid ${smtpStatus.connected ? 'rgba(99, 102, 241, 0.4)' : 'var(--glass-border)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <h5 style={{ margin: 0, fontSize: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)' }}>
                        <svg width="18" height="18" viewBox="0 0 24 24">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                        </svg>
                        {t('staffDashboard.smtpMethodGoogleTitle', 'Opción 1: Conectar con Google (Recomendado)')}
                      </h5>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', padding: '2px 8px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.2)', color: '#818cf8', fontWeight: 600 }}>
                        1 Clic
                      </span>
                    </div>
                    <p className="text-muted fs-13 mb-16" style={{ lineHeight: 1.5 }}>
                      {t('staffDashboard.smtpMethodGoogleDesc', 'Vincula tu cuenta de Google en un solo clic. Seguro, sin exponer contraseñas, directo con Gmail y Google Workspace.')}
                    </p>

                    {smtpStatus.connected && (
                      <div className="mb-16 p-12" style={{ background: 'rgba(16, 185, 129, 0.08)', borderRadius: '8px', border: '1px solid rgba(16, 185, 129, 0.2)', padding: '10px 12px' }}>
                        <p className="mb-0 fs-13" style={{ color: '#10b981', margin: 0 }}>
                          <strong>{t('staffDashboard.smtpGoogleConnected', 'Gmail conectado')}:</strong> {smtpStatus.google_email}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-gap-8 mt-12 flex-wrap" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                    {smtpStatus.connected ? (
                      <button
                        type="button"
                        className="dash-btn dash-btn-danger fs-13"
                        disabled={smtpDisconnecting}
                        onClick={async () => {
                          if (!confirm(t('staffDashboard.smtpGoogleDisconnectConfirm', '¿Desconectar tu cuenta de Google? Si tienes configuración manual guardada, se usará esa.'))) return;
                          setSmtpDisconnecting(true);
                          try {
                            await api.delete('/api/smtp/disconnect');
                            await loadSmtpStatus();
                            addToast(t('staffDashboard.smtpDisconnectSuccess', 'Cuenta de Google desconectada'), 'success');
                          } catch {
                            addToast(t('staffDashboard.smtpDisconnectError', 'Error al desconectar cuenta'), 'error');
                          } finally {
                            setSmtpDisconnecting(false);
                          }
                        }}
                      >
                        {smtpDisconnecting ? t('staffDashboard.loading', 'Desconectando...') : t('staffDashboard.smtpGoogleDisconnect', 'Desconectar cuenta')}
                      </button>
                    ) : (
                      <a
                        href={`/auth/google/smtp?staff_token=${encodeURIComponent(staffToken || '')}`}
                        className="dash-btn dash-btn-primary fs-13 inline-block no-underline"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24">
                          <path fill="#fff" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                          <path fill="#fff" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                          <path fill="#fff" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                          <path fill="#fff" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                        </svg>
                        {t('staffDashboard.smtpGoogleConnect', 'Conectar con Google')}
                      </a>
                    )}
                  </div>
                </div>

                {/* Opción 2: Configuración manual (Contraseña de aplicación) */}
                <div style={{
                  padding: '20px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between'
                }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <h5 style={{ margin: 0, fontSize: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)' }}>
                        <ShieldCheck size={18} className="text-muted" />
                        {t('staffDashboard.smtpMethodManualTitle', 'Opción 2: Configuración manual')}
                      </h5>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', padding: '2px 8px', borderRadius: '10px', background: 'rgba(255, 255, 255, 0.06)', color: 'var(--text-muted)', fontWeight: 600 }}>
                        App Password
                      </span>
                    </div>
                    <p className="text-muted fs-13 mb-16" style={{ lineHeight: 1.5 }}>
                      {t('staffDashboard.smtpMethodManualDesc', 'Si prefieres usar una contraseña de aplicación de 16 caracteres de Gmail u otro proveedor de correo.')}
                    </p>

                    <div className="dash-form-group mb-12" style={{ marginBottom: '12px' }}>
                      <label className="fs-13" style={{ fontSize: '13px', marginBottom: '4px' }}>
                        {t('staffDashboard.smtpEmailLabel', 'Email remitente')}
                      </label>
                      <input
                        type="email"
                        className="glass-input"
                        value={settings.smtp_email || ''}
                        onChange={e => setSettings(p => ({ ...p, smtp_email: e.target.value }))}
                        placeholder={t('staffDashboard.smtpEmailPlaceholder', 'ejemplo@gmail.com')}
                      />
                      <small style={{ fontSize: '11px' }}>{t('staffDashboard.smtpEmailHint', 'Dirección que verán tus clientes al recibir recordatorios')}</small>
                    </div>

                    <div className="dash-form-group mb-8" style={{ marginBottom: '8px' }}>
                      <label className="fs-13" style={{ fontSize: '13px', marginBottom: '4px' }}>
                        {t('staffDashboard.smtpPasswordLabel', 'Contraseña de aplicación (16 caracteres)')}
                      </label>
                      <input
                        type="password"
                        className="glass-input"
                        value={settings.smtp_password || ''}
                        onChange={e => setSettings(p => ({ ...p, smtp_password: e.target.value }))}
                        placeholder={settings.smtp_password_set ? t('staffDashboard.smtpPasswordPlaceholderSet', '•••••••• (configurada, deja vacío para mantener)') : t('staffDashboard.smtpPasswordPlaceholder', 'Contraseña de aplicación (16 caracteres)')}
                        autoComplete="new-password"
                      />
                    </div>

                    <details style={{ marginTop: '10px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--primary)', fontWeight: 500 }}>
                        {t('staffDashboard.smtpHelpToggle', '¿Cómo genero la contraseña de aplicación de Gmail?')}
                      </summary>
                      <div style={{ marginTop: '8px', padding: '10px', background: 'rgba(0,0,0,0.15)', borderRadius: '6px', lineHeight: 1.5 }}>
                        <ol style={{ paddingLeft: '16px', margin: '4px 0' }}>
                          <li>{t('staffDashboard.smtpStep1', 'Ve a tu cuenta de Google → Seguridad y activa la "Verificación en 2 pasos".')}</li>
                          <li>{t('staffDashboard.smtpStep2', 'Busca "Contraseñas de aplicaciones" y crea una nueva con el nombre "Velsoie".')}</li>
                          <li>{t('staffDashboard.smtpStep3', 'Copia los 16 caracteres generados y pégalos en el campo de arriba.')}</li>
                        </ol>
                        <a
                          href="https://myaccount.google.com/apppasswords"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#818cf8', marginTop: '6px' }}
                        >
                          <ExternalLink size={12} />
                          {t('staffDashboard.smtpAppPasswordLink', 'Abrir panel de Contraseñas de Aplicación de Google')}
                        </a>
                      </div>
                    </details>
                  </div>
                </div>
              </div>

              {/* Barra de prueba de envío */}
              <div style={{
                marginTop: '20px',
                padding: '14px 18px',
                borderRadius: '8px',
                background: 'rgba(0, 0, 0, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                border: '1px solid var(--glass-border)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Send size={18} className="text-primary" />
                  <div>
                    <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-main)', display: 'block' }}>
                      {t('staffDashboard.smtpTestSectionTitle', 'Verificar funcionamiento del correo')}
                    </span>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {t('staffDashboard.smtpTestSectionHint', 'Envía un correo de prueba ahora para comprobar que tus clientes recibirán las notificaciones.')}
                    </span>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    className="dash-btn btn btn-secondary fs-13"
                    disabled={testingSmtp}
                    onClick={() => {
                      const defaultTarget = settings.notification_email || settings.smtp_email || '';
                      const target = prompt(t('staffDashboard.smtpTestPrompt', '¿A qué correo deseas enviar el mensaje de prueba?'), defaultTarget);
                      if (target && target.trim().length > 0) {
                        handleTestEmail(target.trim());
                      }
                    }}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    {testingSmtp ? <RefreshCw size={14} className="spin" /> : <Send size={14} />}
                    {testingSmtp ? t('staffDashboard.smtpTesting', 'Enviando prueba...') : t('staffDashboard.smtpTestBtn', 'Enviar correo de prueba')}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Opening Hours */}
          <div className="section-divider">
            <details>
              <summary className="section-header">{t('staffDashboard.hoursTitle')}</summary>
              <div className="dash-form-group">
                <label>{t('staffDashboard.timezoneLabel')}</label>
                <input
                  type="text"
                  className="glass-input"
                  value={settings.timezone || ''}
                  onChange={e => setSettings(p => ({ ...p, timezone: e.target.value }))}
                  placeholder="America/Montevideo"
                />
                <small>{t('staffDashboard.timezoneHint')}</small>
              </div>
              <div className="grid-2">
                <div className="dash-form-group">
                  <label>{t('staffDashboard.openingHourLabel')}</label>
                  <select className="glass-input" value={openingHours.startHour} onChange={e => setOpeningHours(p => ({ ...p, startHour: parseInt(e.target.value, 10) }))}>
                    {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>)}
                  </select>
                </div>
                <div className="dash-form-group">
                  <label>{t('staffDashboard.closingHourLabel')}</label>
                  <select className="glass-input" value={openingHours.endHour} onChange={e => setOpeningHours(p => ({ ...p, endHour: parseInt(e.target.value, 10) }))}>
                    {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{i.toString().padStart(2, '0')}:00</option>)}
                  </select>
                </div>
              </div>
              <div className="dash-form-group mt-8">
                <label>{t('staffDashboard.workDaysLabel')}</label>
                <div className="flex flex-gap-8 flex-wrap">
                  {[
                    { v: 1, l: t('staffDashboard.dayLun') }, { v: 2, l: t('staffDashboard.dayMar') }, { v: 3, l: t('staffDashboard.dayMie') },
                    { v: 4, l: t('staffDashboard.dayJue') }, { v: 5, l: t('staffDashboard.dayVie') }, { v: 6, l: t('staffDashboard.daySab') }, { v: 0, l: t('staffDashboard.dayDom') }
                  ].map(d => (
                    <label key={d.v} className="flex-center flex-gap-4 cursor-pointer text-main">
                      <input type="checkbox" checked={openingHours.workDays.includes(d.v)} onChange={() => {
                        setOpeningHours(p => ({
                          ...p,
                          workDays: p.workDays.includes(d.v) ? p.workDays.filter(w => w !== d.v) : [...p.workDays, d.v].sort(),
                        }));
                      }} />
                      {d.l}
                    </label>
                  ))}
                </div>
              </div>
            </details>
          </div>

          {/* Blocked Dates */}
          <div className="section-divider">
            <details>
              <summary className="section-header">{t('staffDashboard.blockedDatesTitle')}</summary>
              <p className="text-muted mb-12">{t('staffDashboard.blockedDatesHint')}</p>
              <div className="flex flex-gap-8 mb-12">
                <div className="dash-form-group flex-1">
                  <input type="date" className="glass-input" value={newBlockedDate.date} onChange={e => setNewBlockedDate(p => ({ ...p, date: e.target.value }))} />
                </div>
                <div className="dash-form-group flex-1">
                  <input type="text" className="glass-input" value={newBlockedDate.reason} onChange={e => setNewBlockedDate(p => ({ ...p, reason: e.target.value }))} placeholder={t('staffDashboard.blockedDatesReasonPlaceholder')} />
                </div>
                <button className="dash-btn dash-btn-primary nowrap" onClick={handleAddBlockedDate}>{t('staffDashboard.blockedDatesAddLabel')}</button>
              </div>
              {blockedDates.length === 0 ? (
                <p className="fs-14">{t('staffDashboard.blockedDatesEmpty')}</p>
              ) : (
                <div className="overflow-y-auto max-h-300">
                  <table className="table-full">
                    <thead>
                      <tr>
                        <th className="table-cell-header">{t('staffDashboard.blockedDatesDelete')}</th>
                        <th className="table-cell-header">{t('staffDashboard.blockedDatesDateHeader')}</th>
                        <th className="table-cell-header">{t('staffDashboard.blockedDatesReasonHeader')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {blockedDates.map(bd => (
                        <tr key={bd.id}>
                          <td style={{ padding: '6px 10px' }}>
                            <button className="dash-btn dash-btn-danger" onClick={() => handleDeleteBlockedDate(bd.id)}>✕</button>
                          </td>
                          <td className="fs-14">{new Date(bd.date).toLocaleDateString(i18n.language)}</td>
                          <td className="fs-14">{bd.reason || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>
          </div>

          {/* Reminders */}
          <div className="section-divider">
            <details>
              <summary className="section-header">{t('staffDashboard.remindersTitle')}</summary>
              <div className="dash-form-group">
                <label>{t('staffDashboard.reminderHoursLabel')}</label>
                <select className="glass-input" value={settings.reminder_hours ?? 24} onChange={e => setSettings(p => ({ ...p, reminder_hours: parseInt(e.target.value, 10) }))}>
                  {[1, 2, 4, 12, 24, 48, 72].map(h => (
                    <option key={h} value={h}>{h} {h === 1 ? t('staffDashboard.reminderHour') : t('staffDashboard.reminderHours')}</option>
                  ))}
                </select>
                <small>{t('staffDashboard.reminderHoursHint')}</small>
              </div>
            </details>
          </div>

          {/* Captcha */}
          <div className="section-divider">
            <details>
              <summary className="section-header">{t('staffDashboard.captchaTitle')}</summary>
              <div className="dash-form-group">
                <label className="flex-center flex-gap-8 cursor-pointer">
                  <input type="checkbox" checked={!!settings.captcha_enabled} onChange={e => setSettings(p => ({ ...p, captcha_enabled: e.target.checked }))} className="w-18 h-18" />
                  {t('staffDashboard.captchaEnabledLabel')}
                </label>
                <small>{t('staffDashboard.captchaHint')}</small>
              </div>
            </details>
          </div>

          {/* Reviews */}
          <div className="section-divider">
            <details>
              <summary className="section-header">⭐ {t('staffDashboard.reviewsTitle', 'Reseñas')}</summary>
              <div className="dash-form-group">
                <label className="flex-center flex-gap-8 cursor-pointer">
                  <input type="checkbox" checked={settings.reviews_enabled !== false} onChange={e => setSettings(p => ({ ...p, reviews_enabled: e.target.checked }))} className="w-18 h-18" />
                  {t('staffDashboard.reviewsEnabledLabel', 'Aceptar y mostrar reseñas en la página pública')}
                </label>
                <small>{t('staffDashboard.reviewsHint', 'Las reseñas quedan pendientes hasta que las apruebes.')}</small>
              </div>
              <ReviewsManagement />
            </details>
          </div>

          {/* Calendar Sync */}
          <div className="section-divider">
            <details>
              <summary className="section-header">{t('staffDashboard.calendarSyncSettingsTitle')}</summary>
              <p className="text-muted mb-12">{t('staffDashboard.calendarSyncConnectHint')}</p>
              {calendarStatus.connected ? (
                <div>
                  <p className="text-primary mb-8">
                    <span className="connected-dot"></span> {t('staffDashboard.calendarSyncConnected')}
                    {calendarStatus.google_email && <span> — {t('staffDashboard.calendarSyncConnectedAs', { email: calendarStatus.google_email })}</span>}
                  </p>
                  {calendarStatus.last_sync && (
                    <p className="text-muted mb-8">
                      {t('staffDashboard.calendarSyncLastSync', { time: new Date(calendarStatus.last_sync).toLocaleString(i18n.language) })}
                    </p>
                  )}
                  <div className="flex flex-gap-8">
                    <button className="dash-btn dash-btn-success fs-14" disabled={calendarSyncing} onClick={async () => {
                      setCalendarSyncing(true);
                      try {
                        await api.post('/api/calendar/sync');
                      } catch { /* sync failed */ }
                      setCalendarSyncing(false);
                    }}>
                      {calendarSyncing ? t('staffDashboard.calendarSyncSyncing') : t('staffDashboard.calendarSyncSyncNow')}
                    </button>
                    <button className="dash-btn dash-btn-danger fs-14" onClick={async () => {
                      if (!confirm(t('staffDashboard.calendarDisconnectConfirm'))) return;
                      try {
                        await api.delete('/api/calendar/disconnect');
                      } catch { /* disconnect failed */ }
                    }}>
                      {t('staffDashboard.calendarSyncDisconnect')}
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <p className="text-muted mb-8">{t('staffDashboard.calendarSyncNotConnected')}</p>
                  <a href={`/auth/google/calendar?staff_token=${encodeURIComponent(staffToken || '')}`} className="dash-btn dash-btn-primary inline-block no-underline">
                    {t('staffDashboard.calendarSyncConnect')}
                  </a>
                </div>
              )}
            </details>
          </div>

          <div className="dash-form-group full-width text-right mt-12">
            <button type="submit" className="dash-btn dash-btn-success">{t('staffDashboard.saveSettings')}</button>
          </div>
        </form>
      </div>

      {pickerOpen && (
        <LocationPickerModal
          initial={pickerInitial}
          onConfirm={handleConfirmLocation}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
