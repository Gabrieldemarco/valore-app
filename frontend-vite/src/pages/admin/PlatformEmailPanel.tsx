import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api/client';

type Provider = 'hostinger' | 'titan' | 'gmail' | 'custom';
interface Settings {
  provider: Provider; email: string; fromName: string; host: string; port: number;
  secure: boolean; passwordConfigured: boolean; source: 'database' | 'environment' | 'unconfigured';
}
const emptySettings: Settings = { provider: 'hostinger', email: '', fromName: 'Velsoie', host: 'smtp.hostinger.com', port: 465, secure: true, passwordConfigured: false, source: 'unconfigured' };

export default function PlatformEmailPanel({ showToast }: { showToast: (msg: string, type?: 'success' | 'error') => void }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<Settings>(emptySettings);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const tr = useCallback((key: string) => t(`adminDashboard.email.${key}`), [t]);

  const fetchSettings = useCallback(
    () => api.getFresh<{ settings: Settings }>('/api/super-admin/email-settings', 'superAdmin'),
    [],
  );
  const load = async () => {
    const result = await fetchSettings();
    setSettings(result.settings || emptySettings);
  };
  useEffect(() => {
    let active = true;
    fetchSettings()
      .then(result => {
        if (active) setSettings(result.settings || emptySettings);
      })
      .catch(() => {
        if (active) showToast(tr('loadError'), 'error');
      });
    return () => { active = false; };
  }, [fetchSettings, showToast, tr]);

  const updateProvider = (provider: Provider) => setSettings(prev => ({
    ...prev, provider,
    ...(provider === 'hostinger' ? { host: 'smtp.hostinger.com', port: 465, secure: true } : {}),
    ...(provider === 'titan' ? { host: 'smtp.titan.email', port: 465, secure: true } : {}),
    ...(provider === 'gmail' ? { host: 'smtp.gmail.com', port: 465, secure: true } : {}),
    ...(provider === 'custom' ? { host: '', port: 587, secure: false } : {}),
  }));

  const save = async () => {
    setBusy(true);
    try {
      const result = await api.put<{ settings: Settings }>('/api/super-admin/email-settings', { ...settings, password }, 'superAdmin');
      setSettings(result.settings || emptySettings);
      setPassword('');
      showToast(tr('saved'), 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : tr('saveError'), 'error');
    } finally { setBusy(false); }
  };

  const sendTest = async () => {
    setBusy(true);
    try {
      const result = await api.post<{ message: string }>('/api/super-admin/email-settings/test', {}, 'superAdmin');
      showToast(result.message, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : tr('testError'), 'error');
    } finally { setBusy(false); }
  };

  const reset = async () => {
    setBusy(true);
    try {
      await api.delete('/api/super-admin/email-settings', 'superAdmin');
      setPassword('');
      await load();
      showToast(tr('resetDone'), 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : tr('saveError'), 'error');
    } finally { setBusy(false); }
  };

  return <section className="panel">
    <div className="panel-header"><h2>{tr('title')}</h2></div>
    <div className="config-panel">
      <p className="text-muted">{tr('description')}</p>
      <p className="text-muted">{tr(`source_${settings.source}`)}</p>
      <div className="config-grid">
        <div className="form-group"><label>{tr('provider')}</label><select value={settings.provider} onChange={e => updateProvider(e.target.value as Provider)}>
          <option value="hostinger">Hostinger</option><option value="titan">Titan</option><option value="gmail">Gmail</option><option value="custom">{tr('custom')}</option>
        </select></div>
        <div className="form-group"><label>{tr('email')}</label><input type="email" autoComplete="username" value={settings.email} onChange={e => setSettings({ ...settings, email: e.target.value })} placeholder="notificaciones@velsoie.com" /></div>
        <div className="form-group"><label>{tr('fromName')}</label><input value={settings.fromName} onChange={e => setSettings({ ...settings, fromName: e.target.value })} /></div>
        <div className="form-group"><label>{tr('password')}</label><input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder={settings.passwordConfigured ? tr('passwordKeep') : ''} /></div>
        {settings.provider !== 'gmail' && <>
          <div className="form-group"><label>{tr('host')}</label><input value={settings.host} onChange={e => setSettings({ ...settings, host: e.target.value })} /></div>
          <div className="form-group"><label>{tr('port')}</label><input type="number" min="1" max="65535" value={settings.port} onChange={e => setSettings({ ...settings, port: Number(e.target.value) })} /></div>
          <div className="form-group"><label>{tr('secure')}</label><select value={String(settings.secure)} onChange={e => setSettings({ ...settings, secure: e.target.value === 'true' })}><option value="true">SSL ({tr('secureOn')})</option><option value="false">STARTTLS ({tr('secureOff')})</option></select></div>
        </>}
      </div>
      {settings.provider === 'titan' && <p className="text-muted">{tr('titanNote')}</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{tr('save')}</button>
        <button className="btn btn-secondary" disabled={busy || !settings.passwordConfigured} onClick={sendTest}>{tr('test')}</button>
        <button className="btn btn-secondary" disabled={busy} onClick={reset}>{tr('reset')}</button>
      </div>
    </div>
  </section>;
}
