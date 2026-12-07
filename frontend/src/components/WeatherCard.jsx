import { useT } from '../i18n/index.js';

export default function WeatherCard({ weather }) {
  const t = useT();
  if (!weather) return null;

  const current = weather.current ?? {};
  const history = weather.history_summary ?? {};
  const hasEta = typeof weather.eta_hours === 'number';
  const riskPct = typeof weather.risk_pct === 'number' ? weather.risk_pct : 0;

  return (
    <section className="agri-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold sm:text-lg">{t('farmer.weather_title')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[#DCE6DC] bg-[#F6F9F6] px-3 py-1 text-xs font-semibold text-[#14532d] dark:border-[#23382A] dark:bg-[#0B140E] dark:text-[#34D399]">
            ✓ {t('common.offline_cache_ready')}
          </span>
          <span className="rounded-full bg-[#14532d]/10 px-3 py-1 text-xs font-semibold text-[#14532d] dark:bg-[#34D399]/15 dark:text-[#34D399]">
            {hasEta ? t('farmer.eta_label', { hours: weather.eta_hours }) : t('farmer.no_eta')}
          </span>
        </div>
      </div>

      {/* Risk % Gauge Bar */}
      <div className="mt-3">
        <div className="flex justify-between text-xs font-semibold text-gray-600 dark:text-gray-400">
          <span>{t('farmer.risk_label')}</span>
          <span>{riskPct}%</span>
        </div>
        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#DCE6DC] dark:bg-[#23382A]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              riskPct >= 80 ? 'bg-risk-red' : riskPct >= 40 ? 'bg-risk-yellow' : 'bg-risk-green'
            }`}
            style={{ width: `${Math.min(100, riskPct)}%` }}
          />
        </div>
      </div>

      {/* Current Weather 4-metric grid */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="agri-subcard p-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('farmer.temp')}</p>
          <p className="mt-1 text-lg font-bold">{current.temp_c ?? '—'}°C</p>
        </div>
        <div className="agri-subcard p-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('farmer.humidity')}</p>
          <p className="mt-1 text-lg font-bold">{current.humidity_pct ?? '—'}%</p>
        </div>
        <div className="agri-subcard p-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('farmer.rain_now')}</p>
          <p className="mt-1 text-lg font-bold">{current.rain_mm ?? '—'} mm</p>
        </div>
        <div className="agri-subcard p-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t('farmer.wind')}</p>
          <p className="mt-1 text-lg font-bold">{current.wind_kmh ?? '—'} km/h</p>
        </div>
      </div>

      {/* 10-year average vs this week comparison */}
      {history.historical_72h_avg_rain_mm !== undefined && (
        <div className="agri-subcard mt-4 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14532d] dark:text-[#34D399]">
              {t('farmer.history_title')}
            </p>
            {typeof history.anomaly_pct === 'number' && (
              <span className="text-xs font-bold text-[#d97706] dark:text-amber-300">
                +{history.anomaly_pct}%
              </span>
            )}
          </div>
          <div className="mt-2.5 space-y-2">
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-600 dark:text-gray-400">{t('farmer.history_avg')}</span>
                <span className="font-semibold">{history.historical_72h_avg_rain_mm} mm</span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-[#23382A]">
                <div className="h-full rounded-full bg-gray-400 dark:bg-gray-500" style={{ width: '32%' }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-700 dark:text-gray-300">{t('farmer.history_forecast')}</span>
                <span className="font-bold text-[#14532d] dark:text-[#34D399]">
                  {history.forecast_72h_rain_mm} mm
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-[#23382A]">
                <div className="h-full rounded-full bg-[#16a34a] dark:bg-[#34D399]" style={{ width: '88%' }} />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
