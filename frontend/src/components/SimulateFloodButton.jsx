import { useState } from 'react';
import { api } from '../api/client.js';
import { useT } from '../i18n/index.js';

export default function SimulateFloodButton({ onChange }) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  async function trigger(endpoint) {
    if (busy) return;
    setBusy(true);
    try {
      await api(endpoint, { method: 'POST' });
      onChange?.();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => trigger('/api/demo/simulate-flood')}
        className="min-h-12 rounded-xl border border-red-300 bg-red-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-red-700 disabled:opacity-60"
      >
        🌊 {t('officer.simulate_flood')}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => trigger('/api/demo/reset-flood')}
        className="agri-pill"
      >
        ↺ {t('officer.reset_flood')}
      </button>
    </div>
  );
}
