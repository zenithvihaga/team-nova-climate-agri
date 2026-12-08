/** @jsxImportSource ../../i18n/auto */
import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DamageReport, DSDivision, FarmPlot } from '../../types/app';

export const OfficerMap: React.FC<{
  authorizedDs: DSDivision;
  allDs: DSDivision[];
  plots: FarmPlot[];
  reports: DamageReport[];
  floodRiskLevel: string;
}> = ({ authorizedDs, allDs, plots, reports, floodRiskLevel }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [baseMap, setBaseMap] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    if (!containerRef.current) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [authorizedDs.lat, authorizedDs.lng],
      zoom: 11,
      zoomControl: true,
    });
    mapRef.current = map;

    // The base map is optional: divisions and GN centroids are drawn locally and work without it.
    let loaded = 0;
    setBaseMap(navigator.onLine ? 'loading' : 'unavailable');
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors · Team Nova Pilot Geography',
      maxZoom: 17,
    })
      .on('tileload', () => {
        loaded += 1;
        setBaseMap('ready');
      })
      .on('tileerror', () => {
        if (loaded === 0) setBaseMap('unavailable');
      })
      .addTo(map);
    const tileTimeout = window.setTimeout(() => {
      if (loaded === 0) setBaseMap('unavailable');
    }, 6000);

    // Pilot DS divisions overview
    for (const ds of allDs) {
      const isAuthorized = ds.id === authorizedDs.id;
      L.circle([ds.lat, ds.lng], {
        radius: isAuthorized ? 5200 : 2800,
        color: isAuthorized ? '#83B85C' : '#64748b',
        fillColor: isAuthorized
          ? floodRiskLevel === 'severe' || floodRiskLevel === 'high'
            ? '#ef4444'
            : '#168B61'
          : '#334155',
        fillOpacity: isAuthorized ? 0.25 : 0.1,
        weight: isAuthorized ? 2 : 1,
      })
        .bindPopup(
          `<div style="color:#0f172a;font-size:12px;">
            <strong>${ds.name} DS</strong> (${ds.district_name})<br/>
            ${isAuthorized ? 'Authorized Zone-Locked Jurisdiction' : 'Other Pilot Division (Restricted)'}
          </div>`
        )
        .addTo(map)
        .bindTooltip(ds.name, { permanent: isAuthorized, direction: 'top' });
    }

    // GN centroids within authorized DS (privacy-preserving aggregation)
    for (const gn of authorizedDs.gn_divisions) {
      const gnPlots = plots.filter((p) => p.gn_division_id === gn.id);
      const gnReports = reports.filter(
        (r) => r.gn_division_id === gn.id && r.officer_status === 'pending_review'
      );

      L.circleMarker([gn.lat, gn.lng], {
        radius: gnReports.length > 0 ? 11 : 8,
        color: gnReports.length > 0 ? '#f43f5e' : '#D8B45A',
        fillColor: gnReports.length > 0 ? '#f43f5e' : '#168B61',
        fillOpacity: 0.85,
        weight: 2,
      })
        .bindPopup(
          `<div style="color:#0f172a;font-size:12px;">
            <strong>${gn.name}</strong><br/>
            Plots in GN: ${gnPlots.length}<br/>
            Pending Damage Reports: ${gnReports.length}<br/>
            <em>Privacy-preserving GN centroid</em>
          </div>`
        )
        .addTo(map);
    }

    return () => {
      window.clearTimeout(tileTimeout);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [authorizedDs, allDs, plots, reports, floodRiskLevel]);

  return (
    <div className="space-y-3">
      <div className="relative isolate">
        <div
          ref={containerRef}
          data-testid="officer-map"
          data-base-map={baseMap}
          className={`h-[360px] w-full overflow-hidden rounded-2xl border border-white/15 bg-[#071D19] ${baseMap === 'ready' ? '' : 'nova-map-offline'}`}
        />
        {baseMap === 'unavailable' && (
          <p role="status" className="pointer-events-none absolute inset-x-2 bottom-7 z-[500] mx-auto w-fit rounded-xl border border-amber-600 bg-amber-100 px-3 py-2 text-center text-xs font-semibold text-amber-950">
            Street base map unavailable (offline). Division and GN positions are still shown.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#F4F2E8]/75">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-[#168B61] border border-[#83B85C]" />
            Authorized DS Jurisdiction
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-[#D8B45A]" />
            GN Centroid (Active Plots)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-rose-500" />
            GN Pending Damage Alert
          </span>
        </div>
        <span>GN-level centroid precision · No residential coordinates exposed</span>
      </div>
    </div>
  );
};
