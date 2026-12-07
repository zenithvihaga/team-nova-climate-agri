import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, errorKey } from '../../api/client.js';
import BroadcastPanel from '../../components/BroadcastPanel.jsx';
import PortalShell from '../../components/PortalShell.jsx';
import RiskMap from '../../components/RiskMap.jsx';
import SimulateFloodButton from '../../components/SimulateFloodButton.jsx';
import SupplyDemandPanel from '../../components/SupplyDemandPanel.jsx';
import TriageList from '../../components/TriageList.jsx';
import { useT } from '../../i18n/index.js';

export default function OfficerDashboard() {
  const t = useT();
  const location = useLocation();

  const [dash, setDash] = useState(null);
  const [supply, setSupply] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errKey, setErrKey] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [dData, sData] = await Promise.all([
        api('/api/officer/dashboard'),
        api('/api/supply-demand').catch(() => null),
      ]);
      setDash(dData);
      if (sData) setSupply(sData);
      setErrKey(null);
    } catch (err) {
      setErrKey(errorKey(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 60_000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const totalAcres = (dash?.planted_acres_by_crop ?? []).reduce((s, c) => s + (c.acres || 0), 0);
  const impact = dash?.impact_totals ?? {};

  return (
    <PortalShell titleKey="officer.home_title">
      <div className="space-y-5">
        {location.state?.justClaimed && (
          <p role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-900 dark:border-[#22C55E]/40 dark:bg-emerald-950/40 dark:text-emerald-200">
            {t('claim.success')}
          </p>
        )}

        <div className="agri-card flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-5">
          <p className="text-xs font-semibold text-gray-500 dark:text-[#9BA3B0]">● {t('officer.auto_refresh')}</p>
          <SimulateFloodButton onChange={loadAll} />
        </div>

        {loading && (
          <div role="status" className="agri-card flex items-center gap-3 p-5 text-sm">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#15803D] border-t-transparent dark:border-[#22C55E]" />
            <span>{t('common.loading')}</span>
          </div>
        )}

        {errKey && (
          <div role="alert" className="space-y-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
            <p className="text-sm font-semibold">{t(errKey)}</p>
            <button type="button" onClick={loadAll} className="agri-btn-primary w-auto px-4">
              {t('common.retry')}
            </button>
          </div>
        )}

        {dash && (
          <>
            {/* KPI Summary Strip */}
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="agri-card-hover p-4">
                <p className="text-xs text-gray-500 dark:text-[#9BA3B0]">{t('officer.kpi_farmers')}</p>
                <p className="mt-1 text-2xl font-bold">{dash.registered_farmers ?? 0}</p>
              </div>
              <div className="agri-card-hover p-4">
                <p className="text-xs text-gray-500 dark:text-[#9BA3B0]">{t('officer.kpi_acres')}</p>
                <p className="mt-1 text-2xl font-bold text-[#14532D] dark:text-[#22C55E]">{totalAcres.toFixed(1)}</p>
              </div>
              <div className="agri-card-hover p-4">
                <p className="text-xs text-gray-500 dark:text-[#9BA3B0]">{t('officer.kpi_sms')}</p>
                <p className="mt-1 text-2xl font-bold">{dash.sms_stats?.total_sent ?? 0}</p>
              </div>
              <div className="agri-card-hover border-[#15803D]/35 p-4 dark:border-[#22C55E]/35">
                <p className="text-xs text-gray-500 dark:text-[#9BA3B0]">{t('officer.kpi_impact')}</p>
                <p className="mt-1 text-sm font-bold text-[#14532D] dark:text-[#22C55E]">
                  {(impact.water_l ?? 0).toLocaleString()} L · Rs. {(impact.money_rs ?? 0).toLocaleString()} · {impact.co2e_kg ?? 0} kg CO₂e
                </p>
              </div>
            </section>

            {/* Primary Command Grid: 12-DS Risk Map + SMS Broadcast */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <RiskMap dsRisks={dash.ds_risks} />
              </div>
              <div className="xl:col-span-5">
                <BroadcastPanel onSent={loadAll} />
              </div>
            </div>

            {/* Secondary Command Grid: Triage Queue + Supply & Demand */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-6">
                <TriageList reports={dash.relief_queue ?? []} />
              </div>
              <div className="xl:col-span-6">
                <SupplyDemandPanel data={supply} />
              </div>
            </div>
          </>
        )}
      </div>
    </PortalShell>
  );
}
