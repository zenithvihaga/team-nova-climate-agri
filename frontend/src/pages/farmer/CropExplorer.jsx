import { useState } from 'react';
import { api, errorKey } from '../../api/client.js';
import PortalShell from '../../components/PortalShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../i18n/index.js';

const VERIFIED_CROPS = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'];

export default function CropExplorer() {
  const { lang } = useAuth();
  const t = useT();

  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errKey, setErrKey] = useState(null);

  async function explore(targetQuery) {
    const q = String(targetQuery || '').trim();
    if (!q || loading) return;
    setLoading(true);
    setErrKey(null);
    try {
      const data = await api('/api/crop-explorer', {
        method: 'POST',
        body: { crop_name: q, lang },
      });
      setResult(data);
    } catch (err) {
      setErrKey(errorKey(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PortalShell titleKey="explorer.title">
      <div className="space-y-5">
        <section className="agri-card p-4 sm:p-5">
          <h2 className="text-lg font-bold">{t('explorer.title')}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 break-words">{t('explorer.subtitle')}</p>

          <div className="mt-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              {t('explorer.verified_crops')}
            </p>
            <div className="flex flex-wrap gap-2">
              {VERIFIED_CROPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setQuery(c);
                    explore(c);
                  }}
                  className="agri-pill"
                >
                  <span>{t(`crops.${c}`)}</span>
                  <span className="rounded-full bg-[#14532d]/10 px-2 py-0.5 text-[11px] font-bold text-[#14532d] dark:bg-[#34D399]/20 dark:text-[#34D399]">
                    {t('explorer.verified_badge')}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              explore(query);
            }}
            className="mt-5 flex flex-col gap-2.5 sm:flex-row"
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('explorer.search_placeholder')}
              aria-label={t('explorer.search_label')}
              className="agri-input flex-1"
            />
            <button type="submit" disabled={loading || !query.trim()} className="agri-btn-primary sm:w-36">
              {loading ? '...' : t('explorer.search_btn')}
            </button>
          </form>

          {errKey && (
            <p role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
              {t(errKey)}
            </p>
          )}
        </section>

        {result && (
          <section className="agri-card space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold capitalize">{result.crop_name}</h3>
              {result.verified && (
                <span className="rounded-full bg-[#14532d]/10 px-3 py-1 text-xs font-bold text-[#14532d] dark:bg-[#34D399]/20 dark:text-[#34D399]">
                  {t('explorer.verified_badge')}
                </span>
              )}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('explorer.guide_title')}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed break-words">{result.guide}</p>
            </div>

            {result.climate_tip && (
              <p className="rounded-xl border border-[#16a34a]/35 bg-[#16a34a]/10 p-3 text-sm font-medium text-[#14532d] dark:border-[#34D399]/35 dark:bg-[#34D399]/10 dark:text-[#34D399]">
                {result.climate_tip}
              </p>
            )}

            {Array.isArray(result.sources) && result.sources.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  {t('explorer.sources_title')}
                </p>
                <ul className="mt-2 space-y-2">
                  {result.sources.map((src, i) => (
                    <li key={i}>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="agri-pill flex w-full justify-between text-[#14532d] underline underline-offset-4 dark:text-[#34D399]"
                      >
                        <span className="min-w-0 break-words text-left">{src.title}</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </PortalShell>
  );
}
