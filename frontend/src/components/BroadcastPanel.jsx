import { useState } from 'react';
import { api, errorKey } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

export default function BroadcastPanel({ onSent }) {
  const { ds_id, lang: uiLang } = useAuth();
  const t = useT();

  const [message, setMessage] = useState('');
  const [msgLang, setMsgLang] = useState(uiLang || 'si');
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const hasUnicode = /[^\x00-\x7F]/.test(message);
  const limit = hasUnicode ? 96 : 159;
  const chars = message.length;
  const segments = chars === 0 ? 0 : Math.ceil(chars / limit);

  async function handleSend(e) {
    e.preventDefault();
    if (sending || !message.trim()) return;
    setSending(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const data = await api('/api/alerts/send', {
        method: 'POST',
        body: { message: message.trim(), lang: msgLang },
      });
      setStatusMsg(t('officer.sms_sent_ok', { count: data.sent_count ?? data.recipient_count ?? 0 }));
      setMessage('');
      onSent?.();
    } catch (err) {
      if (err.code === 'SMS_COOLDOWN' && err.meta?.retry_after_seconds) {
        setErrorMsg(t('officer.cooldown_wait', { sec: err.meta.retry_after_seconds }));
      } else {
        setErrorMsg(t(errorKey(err)));
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="agri-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold sm:text-lg">{t('officer.broadcast_title')}</h2>
        {ds_id && (
          <span className="rounded-full bg-[#14532d]/10 px-3 py-1 text-xs font-bold text-[#14532d] dark:bg-[#34D399]/20 dark:text-[#34D399]">
            🔒 {ds_id} · {t(`ds.${ds_id}`)}
          </span>
        )}
      </div>

      <form onSubmit={handleSend} className="mt-4 space-y-3.5">
        <div>
          <label htmlFor="sms-lang" className="mb-1.5 block text-sm font-semibold">
            {t('officer.msg_lang')}
          </label>
          <select
            id="sms-lang"
            value={msgLang}
            onChange={(e) => setMsgLang(e.target.value)}
            className="agri-input"
          >
            <option value="si">සිංහල</option>
            <option value="ta">தமிழ்</option>
            <option value="en">English</option>
          </select>
        </div>

        <div>
          <label htmlFor="sms-message" className="mb-1.5 block text-sm font-semibold">
            {t('officer.msg_label')}
          </label>
          <textarea
            id="sms-message"
            rows={3}
            required
            maxLength={640}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('officer.msg_placeholder')}
            className="agri-input min-h-[96px] py-3"
          />
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {t('officer.sms_counter', { chars, segments, limit })}
          </p>
        </div>

        {statusMsg && (
          <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/45 dark:text-emerald-200">
            {statusMsg}
          </p>
        )}

        {errorMsg && (
          <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-900 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
            {errorMsg}
          </p>
        )}

        <button type="submit" disabled={sending} className="agri-btn-primary">
          {sending ? t('officer.sending_sms') : t('officer.send_sms')}
        </button>
      </form>
    </section>
  );
}
