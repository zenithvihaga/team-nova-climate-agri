import React, { createContext, useContext, useEffect, useState } from 'react';
import { LangCode, TRANSLATIONS } from '../i18n/translations';
import { setUiLanguage } from '../i18n/auto/translate';

interface LanguageContextValue {
  lang: LangCode;
  setLang: (lang: LangCode) => void;
  t: (key: string, fallback?: string) => string;
  speakText: (text: string) => { supported: boolean; message: string };
  stopSpeech: () => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const LANG_LOCALE_MAP: Record<LangCode, string> = {
  en: 'en-LK',
  si: 'si-LK',
  ta: 'ta-LK',
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<LangCode>(() => {
    try {
      const saved = localStorage.getItem('nova_lang');
      if (saved === 'si' || saved === 'ta' || saved === 'en') return saved;
    } catch {
      // ignore storage failure
    }
    return 'en';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem('nova_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const setLang = (next: LangCode) => setLangState(next);
  // Set before any child renders so portal screens translate in the same pass.
  setUiLanguage(lang);

  const t = (key: string, fallback?: string): string => {
    return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || fallback || key;
  };

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const speakText = (text: string): { supported: boolean; message: string } => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return {
        supported: false,
        message: 'Speech playback is not supported in this browser.',
      };
    }

    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = lang === 'si' ? 'si' : lang === 'ta' ? 'ta' : 'en';
    const matchingVoice = voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));

    if ((lang === 'si' || lang === 'ta') && voices.length > 0 && !matchingVoice) {
      return {
        supported: false,
        message:
          lang === 'si'
            ? 'No Sinhala TTS voice is installed on this device browser. Reading text directly on screen is recommended.'
            : 'No Tamil TTS voice is installed on this device browser. Reading text directly on screen is recommended.',
      };
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = LANG_LOCALE_MAP[lang];
    if (matchingVoice) utter.voice = matchingVoice;
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);

    return {
      supported: true,
      message: `Playing audio (${matchingVoice?.name || LANG_LOCALE_MAP[lang]}).`,
    };
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, speakText, stopSpeech }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
