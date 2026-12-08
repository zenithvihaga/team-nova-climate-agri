import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../context/LanguageContext';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useLanguage();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-[#83B85C]/40 bg-[#168B61]/25 px-4 py-2 text-sm font-medium text-[#F4F2E8] backdrop-blur-md transition hover:bg-[#168B61]/45 whitespace-nowrap shrink-0"
      >
        <Download className="h-4 w-4" />
        <span>{compact ? 'Install' : t('install_app')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-[#F4F2E8] backdrop-blur-md transition hover:bg-white/20 whitespace-nowrap shrink-0"
        >
          <Smartphone className="h-4 w-4" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#082D24] p-6 text-[#F4F2E8] shadow-2xl">
              <h3 className="text-lg font-semibold">Install Team Nova on iPhone / iPad</h3>
              <p className="mt-2 text-sm text-[#F4F2E8]/80">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-12 w-full rounded-xl bg-[#168B61] py-2.5 text-sm font-medium text-white hover:bg-[#168B61]/90"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
