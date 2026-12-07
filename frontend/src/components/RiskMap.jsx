import { useMemo } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import dsDivisions from '../api/mock/ds_divisions.json';
import { useT } from '../i18n/index.js';

const SRI_LANKA_CENTER = [7.6, 80.7];
const DEFAULT_ZOOM = 7;
const NO_DATA_COLOR = '#6b7280';

export const RISK_COLORS = Object.freeze({
  green: '#16a34a',
  yellow: '#eab308',
  red: '#dc2626',
});

const DS_META = new Map(dsDivisions.ds_divisions.map((d) => [d.ds_id, d]));

export function riskLevel(pct) {
  if (typeof pct !== 'number' || Number.isNaN(pct)) return null;
  if (pct >= 80) return 'red';
  if (pct >= 40) return 'yellow';
  return 'green';
}

export function riskColor(pct) {
  return RISK_COLORS[riskLevel(pct)] ?? NO_DATA_COLOR;
}

const LEGEND = [
  { level: 'green', key: 'map.legend_green', dot: 'bg-risk-green' },
  { level: 'yellow', key: 'map.legend_yellow', dot: 'bg-risk-yellow' },
  { level: 'red', key: 'map.legend_red', dot: 'bg-risk-red' },
];

export default function RiskMap({ dsRisks, height = 'h-[52vh] min-h-[320px]' }) {
  const t = useT();

  const markers = useMemo(() => {
    const list = Array.isArray(dsRisks) ? dsRisks : [];
    const placed = [];
    for (const item of list) {
      const meta = DS_META.get(item?.ds_id);
      if (!meta) continue;
      placed.push({
        ...item,
        coords: [meta.lat, meta.lon],
        main_crops: item.main_crops ?? meta.main_crops ?? [],
      });
    }
    return placed;
  }, [dsRisks]);

  return (
    <section aria-label={t('map.title')} className="agri-card p-4 sm:p-5">
      <h2 className="mb-3 text-base font-bold sm:text-lg">{t('map.title')}</h2>

      <div className={`${height} w-full overflow-hidden rounded-xl border border-[#DCE6DC] dark:border-[#23382A]`}>
        <MapContainer
          center={SRI_LANKA_CENTER}
          zoom={DEFAULT_ZOOM}
          scrollWheelZoom={false}
          className="h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {markers.map((m) => {
            const color = riskColor(m.risk_pct);
            const hasEta = typeof m.eta_hours === 'number';
            const cropText = m.main_crops.map((c) => t(`crops.${c}`)).join(', ');
            return (
              <CircleMarker
                key={m.ds_id}
                center={m.coords}
                radius={14}
                pathOptions={{ color: '#0F1F14', weight: 2, fillColor: color, fillOpacity: 0.88 }}
              >
                <Popup>
                  <div className="space-y-1 text-sm text-neutral-900">
                    <p className="font-bold">{t(`ds.${m.ds_id}`)}</p>
                    <p>{t('map.risk_pct', { pct: m.risk_pct ?? '—' })}</p>
                    <p>{hasEta ? t('map.eta_hours', { hours: m.eta_hours }) : t('map.no_eta')}</p>
                    {cropText && (
                      <p className="text-xs text-neutral-700">
                        {t('map.main_crops')}: {cropText}
                      </p>
                    )}
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      {markers.length === 0 && (
        <p className="agri-subcard mt-3 p-3 text-sm">{t('map.no_data')}</p>
      )}

      <div className="mt-4">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
          {t('map.legend_title')}
        </p>
        <ul className="mt-2 flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:gap-x-6">
          {LEGEND.map(({ level, key, dot }) => (
            <li key={level} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 shrink-0 rounded-full border border-black/30 ${dot}`}
              />
              <span>{t(key)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
