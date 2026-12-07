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

const DS_COORDS = new Map(dsDivisions.ds_divisions.map((d) => [d.ds_id, [d.lat, d.lon]]));
const warnedMissingCoords = new Set();

/** Green < 40, Yellow 40–79, Red >= 80. Returns null when pct is not a number. */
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

export default function RiskMap({ dsRisks, height = 'h-[60vh] min-h-[320px]' }) {
  const t = useT();

  const markers = useMemo(() => {
    const list = Array.isArray(dsRisks) ? dsRisks : [];
    const missing = [];
    const placed = [];
    for (const item of list) {
      const coords = DS_COORDS.get(item?.ds_id);
      if (!coords) {
        if (item?.ds_id && !warnedMissingCoords.has(item.ds_id)) missing.push(item.ds_id);
        continue;
      }
      placed.push({ ...item, coords });
    }
    if (missing.length > 0) {
      missing.forEach((id) => warnedMissingCoords.add(id));
      console.warn(`[RiskMap] No coordinates for ds_id: ${missing.join(', ')} — skipped.`);
    }
    return placed;
  }, [dsRisks]);

  return (
    <section aria-label={t('map.title')}>
      <div className={`${height} w-full overflow-hidden rounded-xl border border-gray-300`}>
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
            return (
              <CircleMarker
                key={m.ds_id}
                center={m.coords}
                radius={14}
                pathOptions={{ color: '#1f2937', weight: 2, fillColor: color, fillOpacity: 0.85 }}
              >
                <Popup>
                  <div className="space-y-1 text-base">
                    <p className="font-bold">{t(`ds.${m.ds_id}`)}</p>
                    <p>{t('map.risk_pct', { pct: m.risk_pct ?? '—' })}</p>
                    <p>{hasEta ? t('map.eta_hours', { hours: m.eta_hours }) : t('map.no_eta')}</p>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>

      {markers.length === 0 && (
        <p className="mt-2 rounded-lg bg-gray-100 p-3 text-gray-700">{t('map.no_data')}</p>
      )}

      <div className="mt-3">
        <p className="font-semibold">{t('map.legend_title')}</p>
        <ul className="mt-1 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-6">
          {LEGEND.map(({ level, key, dot }) => (
            <li key={level} className="flex items-center gap-2">
              <span aria-hidden="true" className={`inline-block h-5 w-5 shrink-0 rounded-full border border-gray-800 ${dot}`} />
              <span>{t(key)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
