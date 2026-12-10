import { useAuth } from '../context/AuthContext.jsx';
import { useVoice } from '../hooks/useVoice.js';
import { useT } from '../i18n/index.js';

export default function VoiceButton({ text, className = '' }) {
  const { lang } = useAuth();
  const t = useT();
  const { speak, stop, speaking, supported } = useVoice();

  if (!supported || !text) return null;

  return (
    <button
      type="button"
      onClick={() => (speaking ? stop() : speak(text, lang))}
      className={`glass-btn ${
        speaking
          ? 'border-[#15803D] text-[#14532D] dark:border-[#22C55E] dark:text-[#22C55E]'
          : ''
      } ${className}`}
    >
      <span aria-hidden="true">{speaking ? '⏹' : '🔊'}</span>
      <span className="break-words">{speaking ? t('common.stop_speaking') : t('common.speak')}</span>
    </button>
  );
}
