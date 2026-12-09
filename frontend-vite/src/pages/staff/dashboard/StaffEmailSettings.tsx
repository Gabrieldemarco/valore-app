import { useEffect, useState } from 'react';
import { api } from '../../../api/client';

interface StaffEmailSettingsValue {
  smtp_email: string;
  smtp_password_set: boolean;
}

export default function StaffEmailSettings() {
  const [email, setEmail] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [passwordSet, setPasswordSet] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ settings: StaffEmailSettingsValue }>('/api/tenant/me/smtp')
      .then(result => {
        if (!active) return;
        setEmail(result.settings.smtp_email || '');
        setPasswordSet(result.settings.smtp_password_set);
      })
      .catch(err => {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar la configuración de correo.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const saveSettings = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await api.put<{ settings: StaffEmailSettingsValue }>('/api/tenant/me/smtp', {
        smtp_email: email.trim(),
        smtp_password: appPassword,
      });
      setEmail(result.settings.smtp_email || email.trim());
      setPasswordSet(result.settings.smtp_password_set);
      setAppPassword('');
      setMessage('Tu correo profesional quedó guardado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración de correo.');
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setSendingTest(true);
    setError('');
    setMessage('');
    try {
      const result = await api.post<{ message: string }>('/api/tenant/me/smtp/test');
      setMessage(result.message || 'Correo de prueba enviado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el correo de prueba.');
    } finally {
      setSendingTest(false);
    }
  };

  const disconnect = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await api.put<{ settings: StaffEmailSettingsValue }>('/api/tenant/me/smtp', { clear: true });
      setEmail(result.settings.smtp_email || '');
      setPasswordSet(false);
      setAppPassword('');
      setMessage('Tu cuenta personal fue desconectada.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración de correo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="section-divider full-width" aria-labelledby="personal-smtp-title">
      <div className="dash-form-section" style={{ padding: '24px' }}>
        <h4 id="personal-smtp-title" style={{ marginTop: 0 }}>Mi correo profesional</h4>
        <p className="text-muted fs-13" style={{ maxWidth: '700px', lineHeight: 1.5 }}>
          Conecta una cuenta propia para que los avisos de los turnos asignados a vos se envíen desde tu correo. Usá una contraseña de aplicación de Gmail, no tu contraseña habitual.
        </p>

        {loading ? <p className="text-muted fs-13">Cargando…</p> : (
          <>
            <p className="fs-13" style={{ color: passwordSet ? '#10b981' : 'var(--text-muted)' }}>
              {passwordSet
                ? `Cuenta conectada: ${email}`
                : 'Todavía no conectaste una cuenta personal.'}
            </p>
            <div className="grid-2">
              <div className="dash-form-group">
                <label htmlFor="staff-smtp-email">Tu correo remitente</label>
                <input
                  id="staff-smtp-email"
                  type="email"
                  className="glass-input"
                  autoComplete="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  placeholder="tucuenta@gmail.com"
                />
              </div>
              <div className="dash-form-group">
                <label htmlFor="staff-smtp-app-password">Contraseña de aplicación de Gmail</label>
                <input
                  id="staff-smtp-app-password"
                  type="password"
                  className="glass-input"
                  autoComplete="new-password"
                  value={appPassword}
                  onChange={event => setAppPassword(event.target.value)}
                  placeholder={passwordSet ? 'Configurada; dejá vacío para conservarla' : 'Pegá la contraseña de aplicación'}
                  required={!passwordSet}
                />
                <small>Google: Seguridad → Verificación en 2 pasos → Contraseñas de aplicaciones. Desconectá la cuenta cuando quieras.</small>
              </div>
            </div>

            {error && <p role="alert" className="auth-error">{error}</p>}
            {message && <p role="status" className="text-success fs-13">{message}</p>}

            <div className="flex flex-wrap flex-gap-8 mt-12">
              <button type="button" className="dash-btn dash-btn-primary" onClick={() => void saveSettings()} disabled={saving || !email.trim()}>
                {saving ? 'Guardando…' : 'Guardar correo'}
              </button>
              <button type="button" className="dash-btn btn btn-secondary" onClick={() => void sendTest()} disabled={sendingTest || !passwordSet}>
                {sendingTest ? 'Enviando prueba…' : 'Enviar correo de prueba'}
              </button>
              {passwordSet && (
                <button type="button" className="dash-btn dash-btn-danger" onClick={() => void disconnect()} disabled={saving}>
                  Desconectar
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
