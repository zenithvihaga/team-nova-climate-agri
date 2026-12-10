/** @jsxImportSource ../../i18n/auto */
import { SmsRecipients } from './SmsRecipients';
import type { SmsRecipient } from '../../demo/store';
import React, { useMemo, useState } from 'react';
import { tr } from '../../i18n/auto/translate';
import {
  ArrowRight,
  CheckCircle2,
  CloudRain,
  Download,
  FileText,
  MapPin,
  Printer,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { EmptyStateCard } from '../EmptyStateCard';
import { FocusDepthGroup, LiquidGlassCard } from '../LiquidGlassCard';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';
import { GlassDropdown } from '../ui/GlassDropdown';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import { localCropLabel } from '../../lib/sosMessage';
import {
  CropCatalogItem,
  DamageReport,
  DSDivision,
  FarmPlot,
  SmsDispatchLog,
} from '../../types/app';

export interface OfficerFarmerSummary {
  farmer_id: string;
  farmer_name: string;
  farmer_ref: string;
  gn_division_id: string;
  plots_count: number;
  total_acres: number;
  crops: string[];
  active_7d: boolean;
  tasks_completed: number;
  pending_issues: number;
}

export const CropIntelligenceView: React.FC<{
  ds: DSDivision;
  plots: FarmPlot[];
  cropsCatalog: CropCatalogItem[];
  cropBreakdown: Array<{ crop_id: string; acres: number; plots: number }>;
}> = ({ ds, plots, cropsCatalog, cropBreakdown }) => {
  const [gnFilter, setGnFilter] = useState('all');
  const [cropFilter, setCropFilter] = useState('all');
  const [selectedCropId, setSelectedCropId] = useState<string>(
    cropBreakdown[0]?.crop_id || 'paddy'
  );

  const filteredPlots = useMemo(() => {
    return plots.filter((p) => {
      const matchGn = gnFilter === 'all' || p.gn_division_id === gnFilter;
      const matchCrop = cropFilter === 'all' || p.crop_id === cropFilter;
      return matchGn && matchCrop;
    });
  }, [plots, gnFilter, cropFilter]);

  const totalAcres = Math.max(
    0.1,
    cropBreakdown.reduce((acc, c) => acc + c.acres, 0)
  );
  const colors = ['#168B61', '#D8B45A', '#75B9D4', '#83B85C', '#d97757'];

  let cumulativePct = 0;
  const donutSegments = cropBreakdown.map((item, idx) => {
    const pct = (item.acres / totalAcres) * 100;
    const start = cumulativePct;
    cumulativePct += pct;
    return { ...item, pct, start, color: colors[idx % colors.length] };
  });

  const detailCrop = cropsCatalog.find((c) => c.id === selectedCropId);
  const selectedStats = cropBreakdown.find((c) => c.crop_id === selectedCropId);
  const selectedCropPlots = plots.filter((p) => p.crop_id === selectedCropId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">
            Crop Intelligence · {ds.name} DS
          </h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            Select a crop card to focus stage distribution, weather exposure, and estimated harvest assumptions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="min-w-[175px]">
            <GlassDropdown
              ariaLabel="Filter by GN division"
              value={gnFilter}
              onChange={setGnFilter}
              compact
              options={[
                { value: 'all', label: 'All GN Divisions' },
                ...ds.gn_divisions.map((g) => ({ value: g.id, label: g.name })),
              ]}
            />
          </div>
          <div className="min-w-[155px]">
            <GlassDropdown
              ariaLabel="Filter by crop"
              value={cropFilter}
              onChange={setCropFilter}
              align="right"
              compact
              options={[
                { value: 'all', label: 'All Crops' },
                ...cropBreakdown.map((c) => ({
                  value: c.crop_id,
                  label: c.crop_id.charAt(0).toUpperCase() + c.crop_id.slice(1),
                  icon: <CropBotanicalAsset cropId={c.crop_id} size="xs" animated={false} />,
                })),
              ]}
            />
          </div>
        </div>
      </div>

      {/* Stylized Botanical Crop Selector Cards with Liquid Glass 2.0 + FocusDepthGroup */}
      <FocusDepthGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {donutSegments.map((seg) => {
          const active = selectedCropId === seg.crop_id;
          return (
            <LiquidGlassCard
              key={seg.crop_id}
              elevationSize="large"
              selected={active}
              onClick={() => setSelectedCropId(seg.crop_id)}
              className="overflow-hidden"
            >
              <div className="relative">
                <CropBotanicalAsset
                  cropId={seg.crop_id}
                  size="lg"
                  className="h-28 rounded-none"
                  label={`${seg.crop_id} crop intelligence visual`}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#06141B]/90 to-transparent" />
                <span className="absolute bottom-2 left-3 font-display text-base font-bold capitalize text-white">
                  {seg.crop_id}
                </span>
              </div>
              <div className="p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#F4F2E8]/70">Registered Area</span>
                  <span className="font-mono-tabular font-bold text-[#83B85C]">
                    {seg.acres} ac ({Math.round(seg.pct)}%)
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[#F4F2E8]/70">Active Plots</span>
                  <span className="font-mono-tabular">{seg.plots} plots</span>
                </div>
              </div>
            </LiquidGlassCard>
          );
        })}
      </FocusDepthGroup>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Donut Breakdown */}
        <LiquidGlassCard className="p-6 lg:col-span-5">
          <h3 className="font-display text-lg font-semibold">Cultivated Area Distribution</h3>
          <div className="mt-5 flex flex-wrap items-center gap-6">
            <svg width="150" height="150" viewBox="0 0 120 120" className="shrink-0">
              {donutSegments.map((seg) => {
                const r = 44;
                const circ = 2 * Math.PI * r;
                const dash = (seg.pct / 100) * circ;
                const offset = -((seg.start / 100) * circ);
                return (
                  <circle
                    key={seg.crop_id}
                    cx="60"
                    cy="60"
                    r={r}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="18"
                    strokeDasharray={`${dash} ${circ}`}
                    strokeDashoffset={offset}
                    transform="rotate(-90 60 60)"
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    onClick={() => setSelectedCropId(seg.crop_id)}
                  />
                );
              })}
              <text
                x="60"
                y="64"
                textAnchor="middle"
                fill="#F4F2E8"
                fontSize="13"
                fontWeight="700"
                className="font-mono-tabular"
              >
                {totalAcres.toFixed(1)} ac
              </text>
            </svg>

            <div className="flex-1 space-y-2 text-xs">
              {donutSegments.map((seg) => (
                <button
                  key={seg.crop_id}
                  type="button"
                  onClick={() => setSelectedCropId(seg.crop_id)}
                  className={`flex min-h-10 w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition ${
                    selectedCropId === seg.crop_id ? 'bg-white/15 ring-1 ring-[#83B85C]/50' : 'hover:bg-white/5'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 capitalize">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    {seg.crop_id}
                  </span>
                  <span className="font-mono-tabular font-semibold">
                    {seg.acres} ac ({Math.round(seg.pct)}%)
                  </span>
                </button>
              ))}
            </div>
          </div>
        </LiquidGlassCard>

        {/* Detailed Crop Drill-down */}
        <LiquidGlassCard className="p-6 lg:col-span-7" emphasis="elevated">
          <p className="text-xs text-[#D8B45A]">Focused Crop Analytical Drill-Down</p>
          <h3 className="mt-1 font-display text-2xl font-bold capitalize">
            {detailCrop?.name || selectedCropId}
          </h3>

          {selectedStats && detailCrop ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-white/12 py-3 text-sm">
                <div>
                  <p className="font-mono-tabular text-xl font-bold">{selectedStats.acres} ac</p>
                  <p className="text-xs text-[#F4F2E8]/65">Registered Pilot Area</p>
                </div>
                <div>
                  <p className="font-mono-tabular text-xl font-bold">{selectedStats.plots}</p>
                  <p className="text-xs text-[#F4F2E8]/65">Cultivation Plots</p>
                </div>
                <div>
                  <p className="font-mono-tabular text-xl font-bold text-[#83B85C]">
                    {Math.round(
                      selectedStats.acres * detailCrop.expected_yield_kg_per_acre[0]
                    ).toLocaleString()}
                    –
                    {Math.round(
                      selectedStats.acres * detailCrop.expected_yield_kg_per_acre[1]
                    ).toLocaleString()}{' '}
                    kg
                  </p>
                  <p className="text-xs text-[#F4F2E8]/65">Est. Harvest Range</p>
                </div>
              </div>

              {/* Stage Breakdown Visualization */}
              <div className="space-y-2 text-xs">
                <p className="font-semibold text-[#75B9D4]">
                  Reported Stage Breakdown ({selectedCropPlots.length} plots)
                </p>
                {selectedCropPlots.map((pl) => (
                  <div key={pl.id} className="flex items-center justify-between rounded-lg bg-black/25 px-3 py-2">
                    <span className="font-medium">{pl.plot_name}</span>
                    <span className="text-[#D8B45A]">{pl.farmer_reported_stage}</span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-[#F4F2E8]/75">
                <strong>Yield Assumption & Uncertainty:</strong> Estimate uses Sri Lankan catalog range (
                {detailCrop.expected_yield_kg_per_acre[0]}–{detailCrop.expected_yield_kg_per_acre[1]}{' '}
                kg/acre) and assumes absence of severe flood loss or pest outbreak. Not a guaranteed harvest outcome.
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#F4F2E8]/65">Select a crop to inspect analytics.</p>
          )}
        </LiquidGlassCard>
      </div>

      {/* Comparative Plot Table */}
      {filteredPlots.length === 0 ? (
        <EmptyStateCard
          variant="no_records"
          title="No matching plots for selected filters"
          description="Adjust GN division or crop filters to view registered cultivation plots."
          actionLabel="Reset Filters"
          onAction={() => {
            setGnFilter('all');
            setCropFilter('all');
          }}
        />
      ) : (
        <LiquidGlassCard className="overflow-x-auto p-5" interactive={false}>
          <h3 className="font-display text-lg font-semibold">Registered Plots in Scope</h3>
          <table className="mt-4 w-full text-left text-sm">
            <thead className="border-b border-white/12 text-xs text-[#F4F2E8]/65">
              <tr>
                <th className="py-2.5 pr-4">Plot</th>
                <th className="py-2.5 pr-4">Crop</th>
                <th className="py-2.5 pr-4">Farmer-Reported Stage</th>
                <th className="py-2.5 pr-4">Expected Timeline</th>
                <th className="py-2.5 pr-4 text-right">Area</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {filteredPlots.map((p) => (
                <tr key={p.id} className="hover:bg-white/5">
                  <td className="py-3 pr-4 font-medium">{p.plot_name}</td>
                  <td className="py-3 pr-4 capitalize">{p.crop_id}</td>
                  <td className="py-3 pr-4 text-[#F4F2E8]/85">{p.farmer_reported_stage}</td>
                  <td className="py-3 pr-4 text-xs text-[#D8B45A]">{p.expected_stage}</td>
                  <td className="py-3 text-right font-mono-tabular">
                    {p.area_value} {p.area_unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </LiquidGlassCard>
      )}
    </div>
  );
};

export const FarmerIntelligenceView: React.FC<{
  farmers: OfficerFarmerSummary[];
  plots: FarmPlot[];
  reports: DamageReport[];
}> = ({ farmers, plots, reports }) => {
  const { lang } = useLanguage();
  const [query, setQuery] = useState('');
  const [selectedFarmer, setSelectedFarmer] = useState<OfficerFarmerSummary | null>(
    farmers[0] || null
  );

  const filtered = farmers.filter(
    (f) =>
      f.farmer_name.toLowerCase().includes(query.toLowerCase()) ||
      f.farmer_ref.toLowerCase().includes(query.toLowerCase())
  );

  const farmerPlots = selectedFarmer
    ? plots.filter((p) => p.farmer_id === selectedFarmer.farmer_id)
    : [];
  const farmerReports = selectedFarmer
    ? reports.filter((r) => r.farmer_id === selectedFarmer.farmer_id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Farmer Intelligence Directory</h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            Privacy-preserving farmer records (private phone numbers and NIC identifiers are never exposed).
          </p>
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search farmer name or reference ID..."
          className="min-h-11 w-full sm:w-auto sm:min-w-[260px] rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          variant="no_records"
          title="No farmers matched your search"
          description="Try another farmer name or reference ID."
          actionLabel="Clear Search"
          onAction={() => setQuery('')}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <LiquidGlassCard className="overflow-x-auto p-5 lg:col-span-7" interactive={false}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/12 text-xs text-[#F4F2E8]/65">
                <tr>
                  <th className="py-2 pr-3">Farmer</th>
                  <th className="py-2 pr-3">{IS_LIVE_API ? 'Phone (masked)' : 'Ref ID'}</th>
                  <th className="py-2 pr-3">Crops</th>
                  <th className="py-2 pr-3 text-right">Acres</th>
                  <th className="py-2 text-right">Tasks Done</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filtered.map((f) => (
                  <tr
                    key={f.farmer_id}
                    onClick={() => setSelectedFarmer(f)}
                    className={`cursor-pointer transition hover:bg-white/10 ${
                      selectedFarmer?.farmer_id === f.farmer_id ? 'bg-white/12' : ''
                    }`}
                  >
                    <td className="py-3 pr-3 font-medium">{f.farmer_name}</td>
                    <td className="py-3 pr-3 font-mono-tabular text-xs text-[#D8B45A]">
                      {f.farmer_ref}
                    </td>
                    <td className="py-3 pr-3">
                      {f.crops.length ? f.crops.map((c) => localCropLabel(c, lang)).join(', ') : '—'}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono-tabular">{f.total_acres}</td>
                    <td className="py-3 text-right font-mono-tabular">{f.tasks_completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </LiquidGlassCard>

          <LiquidGlassCard className="p-6 lg:col-span-5" emphasis="elevated" interactive={false}>
            {selectedFarmer ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-[#83B85C]">{selectedFarmer.farmer_ref}</p>
                  <h3 className="mt-1 font-display text-2xl font-bold">
                    {selectedFarmer.farmer_name}
                  </h3>
                  <p className="text-xs text-[#F4F2E8]/70">
                    GN Division: {selectedFarmer.gn_division_id} · Active in last 7 days
                  </p>
                </div>
                <div className="space-y-2 border-t border-white/12 pt-3 text-xs">
                  <p className="font-semibold text-[#D8B45A]">Plots ({farmerPlots.length})</p>
                  {farmerPlots.map((p) => (
                    <div key={p.id} className="rounded-lg bg-black/25 p-2.5">
                      <strong>{p.plot_name}</strong> · {localCropLabel(p.crop_id, lang)} ({p.area_value} {p.area_unit}) —{' '}
                      {p.farmer_reported_stage}
                    </div>
                  ))}
                </div>
                <div className="space-y-2 border-t border-white/12 pt-3 text-xs">
                  <p className="font-semibold text-[#75B9D4]">
                    Reported Issues ({farmerReports.length})
                  </p>
                  {farmerReports.length === 0 ? (
                    <p className="text-[#F4F2E8]/60">No damage reports submitted.</p>
                  ) : (
                    farmerReports.map((r) => (
                      <div key={r.id} className="rounded-lg bg-black/25 p-2.5">
                        <span className="font-mono-tabular text-[#D8B45A]">{r.reference_number}</span>{' '}
                        · {r.description}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#F4F2E8]/65">Select a farmer row to inspect permitted details.</p>
            )}
          </LiquidGlassCard>
        </div>
      )}
    </div>
  );
};

export const SmsOperationsView: React.FC<{
  ds: DSDivision;
  logs: SmsDispatchLog[];
  recipients: SmsRecipient[];
  registeredFarmers: number;
  onDispatched: () => void;
}> = ({ ds, logs, recipients, registeredFarmers, onDispatched }) => {
  const [gnId, setGnId] = useState('all');
  const [category, setCategory] = useState('weather_advisory');
  const { lang } = useLanguage();
  const [sendLang, setSendLang] = useState<'en' | 'si' | 'ta'>(lang);
  // Live alerts are limited to two SMS segments, so the defaults there are shorter.
  const [msgEn, setMsgEn] = useState(
    IS_LIVE_API
      ? 'Team Nova: Heavy rain expected. Clear field drains and delay fertilizer.'
      : `[DEMO] Team Nova: Heavy rain expected in ${ds.name}. Clear paddy drains and delay fertilizer.`
  );
  const [msgSi, setMsgSi] = useState(
    IS_LIVE_API
      ? 'Team Nova: වැසි අවදානමක්. වක්කඩ පිරිසිදු කර පොහොර යෙදීම කල් දමන්න.'
      : `[DEMO] Team Nova: ${ds.name} ප්‍රදේශයට වැසි අවදානමක්. කුඹුරු වක්කඩ පිරිසිදු කර පොහොර යෙදීම කල් දමන්න.`
  );
  const [msgTa, setMsgTa] = useState(
    IS_LIVE_API
      ? 'Team Nova: மழை எச்சரிக்கை. வயல் வடிகால்களை சுத்தம் செய்யவும்.'
      : `[DEMO] Team Nova: ${ds.name} பகுதியில் மழை எச்சரிக்கை. வயல் வடிகால்களை சுத்தம் செய்யவும்.`
  );
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const recipientCount = IS_LIVE_API
    ? registeredFarmers
    : recipients.filter((r) => gnId === 'all' || r.gn_division_id === gnId).length;

  const handlePreviewDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ sms_log: SmsDispatchLog; sent_count?: number; failed_count?: number }>('/api/officer/sms-send', {
        method: 'POST',
        body: JSON.stringify({
          ds_division_id: ds.id,
          gn_division_id: gnId,
          category,
          message_en: msgEn,
          message_si: msgSi,
          message_ta: msgTa,
          dry_run_confirmed: confirmed,
          send_lang: sendLang,
        }),
      });
      setFeedback(
        !IS_LIVE_API
          ? `DRY RUN recorded for ${res.sms_log.recipient_count} fictional recipient(s). No SMS was sent.`
          : res.sms_log.mode === 'DRY_RUN_SIMULATION'
          ? `DRY RUN recorded for ${res.sms_log.recipient_count} registered farmer(s). No SMS was sent.`
          : `Server sent ${res.sent_count} of ${res.sms_log.recipient_count} SMS (${res.failed_count} failed).`
      );
      setConfirmed(false);
      onDispatched();
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">
            Geo-Targeted Feature-Phone SMS Operations
          </h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            {IS_LIVE_API ? 'One language per alert, sent to the whole DS division. The server applies a 30-minute cooldown.' : 'Dry-run simulation only. Two-way replies are not integrated yet.'}
          </p>
        </div>
        <span className="rounded-xl border border-amber-400/40 bg-amber-950/60 px-3.5 py-2 text-xs font-semibold text-amber-200">
          {IS_LIVE_API ? 'SERVER DECIDES DRY RUN · DEMO OFFICERS NEVER SEND' : 'DRY-RUN MODE ACTIVE · NO REAL SMS SENT'}
        </span>
      </div>

      {/* Visual Operations Communication Flow */}
      <LiquidGlassCard className="p-5" interactive={false}>
        <p className="mb-3 text-xs font-semibold text-[#75B9D4]">
          Communication workflow ({ds.name} DS) — demonstration
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: <CloudRain className="h-4 w-4 text-[#75B9D4]" />,
              step: '1. Weather Intelligence',
              detail: IS_LIVE_API ? 'Server forecast · officer judgement' : 'Demo weather · officer judgement',
            },
            {
              icon: <ShieldCheck className="h-4 w-4 text-[#D8B45A]" />,
              step: '2. Officer Review',
              detail: `${ds.name} ${tr('DS Zone-Locked Approval')}`,
            },
            {
              icon: <MapPin className="h-4 w-4 text-[#83B85C]" />,
              step: '3. Geo-Target Scope',
              detail: IS_LIVE_API
                ? `${tr('Whole DS ·')} ${recipientCount} ${tr('registered farmers')}`
                : `${gnId === 'all' ? `${ds.gn_divisions.length} GN Divisions` : gnId} · ${recipientCount} Demo`,
            },
            {
              icon: <Radio className="h-4 w-4 text-[#168B61]" />,
              step: '4. Delivery',
              detail: IS_LIVE_API ? 'Server SMS gateway' : 'Not connected — dry run only',
            },
          ].map((node, i) => (
            <div
              key={i}
              className="flex items-start gap-3 rounded-xl border border-white/12 bg-black/25 p-3.5"
            >
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/8">
                {node.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">{node.step}</p>
                <p className="mt-0.5 text-[11px] text-[#F4F2E8]/70">{node.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </LiquidGlassCard>

      <div className="grid gap-6 lg:grid-cols-12">
        <LiquidGlassCard className="p-6 lg:col-span-7" interactive={false}>
          <form onSubmit={handlePreviewDispatch} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              {IS_LIVE_API ? (
              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Send language</label>
                <GlassDropdown
                  ariaLabel="SMS send language"
                  value={sendLang}
                  onChange={(v) => setSendLang(v as 'en' | 'si' | 'ta')}
                  options={[
                    { value: 'en', label: 'English' },
                    { value: 'si', label: 'සිංහල' },
                    { value: 'ta', label: 'தமிழ்' },
                  ]}
                />
              </div>
              ) : (
              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Target GN Division</label>
                <GlassDropdown
                  ariaLabel="Target GN Division"
                  value={gnId}
                  onChange={setGnId}
                  options={[
                    { value: 'all', label: `${tr('All GN Divisions')} (${ds.name})` },
                    ...ds.gn_divisions.map((g) => ({ value: g.id, label: g.name })),
                  ]}
                />
              </div>
              )}
              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Category</label>
                <GlassDropdown
                  ariaLabel="SMS Category"
                  value={category}
                  onChange={setCategory}
                  options={[
                    { value: 'weather_advisory', label: 'Weather Advisory' },
                    { value: 'flood_preparedness', label: 'Flood Preparedness' },
                    { value: 'pest_alert', label: 'Pest Alert' },
                    { value: 'relief_update', label: 'Relief Update' },
                  ]}
                />
              </div>
              <div>
                <span className="block text-xs text-[#F4F2E8]/75">Recipients</span>
                <div className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-white/12 bg-black/25 px-3 font-mono-tabular text-sm font-bold text-[#D8B45A]">
                  <Users className="h-4 w-4 shrink-0" />
                  <span data-testid="sms-recipient-count">{recipientCount}{IS_LIVE_API ? '' : ' (fictional)'}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="flex justify-between text-xs text-[#F4F2E8]/75"><span>English SMS Preview</span><span className="font-mono-tabular">{msgEn.length} characters</span></label>
              <textarea
                rows={2}
                value={msgEn}
                onChange={(e) => setMsgEn(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-black/35 p-2.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="flex justify-between text-xs text-[#F4F2E8]/75"><span>Sinhala (සිංහල) SMS Preview</span><span className="font-mono-tabular">{msgSi.length} characters</span></label>
              <textarea
                rows={2}
                value={msgSi}
                onChange={(e) => setMsgSi(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-black/35 p-2.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="flex justify-between text-xs text-[#F4F2E8]/75"><span>Tamil (தமிழ்) SMS Preview</span><span className="font-mono-tabular">{msgTa.length} characters</span></label>
              <textarea
                rows={2}
                value={msgTa}
                onChange={(e) => setMsgTa(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-black/35 p-2.5 text-xs text-white"
              />
            </div>

            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="h-5 w-5 accent-[#168B61]"
              />
              <span>
                {IS_LIVE_API ? 'I have reviewed the selected message and authorize this alert for ' : 'I have reviewed the trilingual messages and authorize logging a Dry-Run SMS preview for '}{ds.name} DS.
              </span>
            </label>

            <button
              type="submit"
              disabled={sending || !confirmed}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white disabled:opacity-45"
            >
              <Send className="h-4 w-4" />
              <span>{sending ? 'Logging Preview...' : IS_LIVE_API ? 'Send DS Alert' : 'Log Dry-Run SMS Dispatch'}</span>
            </button>

            {feedback && <p role="status" className="text-xs text-[#83B85C]">{feedback}</p>}
          </form>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-6 lg:col-span-5" interactive={false}>
          <h3 className="font-display text-lg font-semibold">{IS_LIVE_API ? 'Alert history' : 'Dry-run history'}</h3>
          <p className="mt-1 text-xs text-[#F4F2E8]/65">
            {IS_LIVE_API ? 'Recorded by the Team Nova server.' : 'Stored on this device only.'}
          </p>
          <div className="nova-scroll mt-4 space-y-3 max-h-[420px] overflow-y-auto">
            {logs.length === 0 ? (
              <EmptyStateCard
                variant="no_alerts"
                title="No SMS dry-run logs recorded yet"
                description="Review and log a trilingual dry-run preview on the left to test the communication pipeline."
              />
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-white/12 bg-black/25 p-3.5 text-xs space-y-2"
                >
                  <div className="flex justify-between font-semibold text-[#D8B45A]">
                    <span className="capitalize">{log.category.replace(/_/g, ' ')}</span>
                    <span>{log.mode}</span>
                  </div>
                  <p className="text-[#F4F2E8]/85">{log.message_en}</p>
                  <p className="text-[#75B9D4]">
                    {log.recipient_count} {IS_LIVE_API ? 'recipient(s)' : 'fictional recipient(s)'} · {log.status}
                  </p>
                </div>
              ))
            )}
          </div>
        </LiquidGlassCard>
      </div>

      {!IS_LIVE_API && <SmsRecipients recipients={recipients} selectedGn={gnId} onChanged={onDispatched} />}
    </div>
  );
};

export const ReliefTriageView: React.FC<{
  reports: DamageReport[];
  onUpdated: () => void;
}> = ({ reports, onUpdated }) => {
  const [selectedSlip, setSelectedSlip] = useState<DamageReport | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const updateStatus = async (
    id: string,
    status: DamageReport['officer_status'],
    note?: string
  ) => {
    setSavingId(id);
    try {
      await apiRequest(`/api/officer/damage-reports/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ officer_status: status, officer_note: note }),
      });
      onUpdated();
    } finally {
      setSavingId(null);
    }
  };

  const suggestTriage = async (id: string) => {
    setSavingId(id);
    try {
      await apiRequest(`/api/officer/damage-reports/${id}`, { method: 'PATCH', body: JSON.stringify({ run_triage: true }) });
      onUpdated();
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold">Relief Triage & Claim Preview</h2>
        <p className="mt-1 text-sm text-[#F4F2E8]/75">
          {IS_LIVE_API
            ? 'Reports are ordered and prioritised by the server. A priority is a suggestion for review and never denies assistance. Status updates are not available yet.'
            : 'Reports stay UNTRIAGED until an officer asks for a suggestion. The suggestion is a simulated rule, not AI, and never denies assistance.'}
        </p>
      </div>

      {reports.length === 0 ? (
        <EmptyStateCard
          variant="no_alerts"
          title="No pending damage reports"
          description="All damage submissions in your authorized DS division have been reviewed."
        />
      ) : (
        <div className="space-y-4">
          {reports.map((r) => {
            const triagePriority = r.triage_priority ?? r.ai_triage_priority ?? 'pending_review';
            const triageReason =
              r.triage_reason ?? r.ai_triage_reason ?? 'Triage reason unavailable (unverified).';
            const priorityScore = typeof r.priority_score === 'number' ? r.priority_score : null;
            const isUntriaged = !triagePriority || triagePriority === 'pending_review';

            return (
              <LiquidGlassCard key={r.id} className="p-5" interactive={false}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="max-w-2xl space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-tabular font-bold text-[#D8B45A]">
                        {r.reference_number}
                      </span>
                      <span>·</span>
                      <span className="uppercase font-semibold text-rose-300">
                        {isUntriaged ? 'Untriaged (Unverified)' : `${IS_LIVE_API ? 'Priority' : 'Simulated priority'}: ${triagePriority}`}
                      </span>
                      <span>·</span>
                      <span className="font-mono-tabular text-[#D8B45A]">
                        {priorityScore !== null
                          ? `${tr('Score:')} ${priorityScore}`
                          : 'Score: — (unverified)'}
                      </span>
                      <span>·</span>
                      <span className="capitalize">{r.officer_status.replace(/_/g, ' ')}</span>
                      {r.is_sos && (
                        <>
                          <span>·</span>
                          <span className="font-bold text-rose-400">SOS FLAGGED</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-semibold">
                      {r.farmer_name} ({r.farmer_ref}) — {r.plot_name} ({r.crop_id})
                    </h3>
                    <p className="text-sm text-[#F4F2E8]/85">{r.description}</p>
                    <p className="text-xs text-[#75B9D4]">{triageReason}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!IS_LIVE_API && isUntriaged && (
                      <button
                        type="button"
                        disabled={savingId === r.id}
                        onClick={() => suggestTriage(r.id)}
                        className="min-h-12 rounded-xl border border-[#75B9D4]/50 bg-[#75B9D4]/15 px-3.5 text-xs font-medium"
                      >
                        Suggest priority (simulated)
                      </button>
                    )}
                  {!IS_LIVE_API && (
                  <>
                  <button
                    type="button"
                    disabled={savingId === r.id}
                    onClick={() =>
                      updateStatus(r.id, 'field_visit_scheduled', 'Field visit queued by officer')
                    }
                    className="min-h-12 rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-medium hover:bg-white/20"
                  >
                    Schedule Field Visit
                  </button>
                  <button
                    type="button"
                    disabled={savingId === r.id}
                    onClick={() =>
                      updateStatus(r.id, 'verified_relief_queued', 'Verified for relief review')
                    }
                    className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-[#168B61] px-3.5 text-xs font-semibold text-white hover:bg-[#199e6f]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Confirm Relief Queue</span>
                  </button>
                  </>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedSlip(r)}
                    className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-[#D8B45A]/45 bg-[#D8B45A]/15 px-3.5 text-xs font-medium text-[#F4F2E8]"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Prototype Claim Slip</span>
                  </button>
                </div>
              </div>
            </LiquidGlassCard>
            );
          })}
        </div>
      )}

      {selectedSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="print-only-card w-full max-w-lg rounded-2xl border border-white/20 bg-[#08221D] p-6 text-[#F4F2E8] shadow-2xl">
            <div className="border-b border-white/15 pb-3">
              <p className="text-xs font-bold uppercase text-amber-300">
                UNOFFICIAL PROTOTYPE DEMONSTRATION DOCUMENT — NOT AN OFFICIAL GOVERNMENT CLAIM
              </p>
              <h3 className="mt-1 font-display text-xl font-bold">
                Team Nova Prototype Disaster Claim Slip
              </h3>
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <p>
                <strong>Reference:</strong>{' '}
                <span className="font-mono-tabular">{selectedSlip.reference_number}</span>
              </p>
              <p>
                <strong>Farmer:</strong> {selectedSlip.farmer_name} ({selectedSlip.farmer_ref})
              </p>
              <p>
                <strong>Plot & Crop:</strong> {selectedSlip.plot_name} ({selectedSlip.crop_id})
              </p>
              <p>
                <strong>Division:</strong> {selectedSlip.ds_division_id} ·{' '}
                {selectedSlip.gn_division_id}
              </p>
              <p>
                <strong>Category & Severity:</strong> {selectedSlip.category.replace(/_/g, ' ')} (
                {selectedSlip.reported_severity})
              </p>
              <p>
                <strong>Officer Review Status:</strong>{' '}
                {selectedSlip.officer_status.replace(/_/g, ' ')}
              </p>
              <p className="pt-2 text-xs text-[#F4F2E8]/70">
                Generated at {new Date().toISOString()} · Demonstration prototype slip with zero official government seal.
              </p>
            </div>
            <div className="no-print mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedSlip(null)}
                className="min-h-11 rounded-xl border border-white/20 px-4 text-xs"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white"
              >
                <Printer className="h-4 w-4" />
                <span>Print Claim Slip</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ReportsAndSupplyView: React.FC<{
  mode: 'supply' | 'reports';
  ds: DSDivision;
  kpis: Record<string, number>;
  plots: FarmPlot[];
  farmers: OfficerFarmerSummary[];
  reports: DamageReport[];
  smsLogs: SmsDispatchLog[];
  supplyRows: Array<{
    crop_id: string;
    crop_name: string;
    pilot_acres: number;
    estimated_harvest_kg: number;
    demo_regional_demand_kg: number;
    balance_kg: number;
    status: string;
    salvage_guidance: string;
  }>;
}> = ({ mode, ds, kpis, plots, farmers, reports, smsLogs, supplyRows }) => {
  const { lang } = useLanguage();
  const [reportCategory, setReportCategory] = useState('Crop Distribution Report');
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  if (mode === 'supply') {
    const maxKg = Math.max(
      1000,
      ...supplyRows.flatMap((r) => [r.estimated_harvest_kg, r.demo_regional_demand_kg])
    );

    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold">
            Crop Supply, Demand & Zero-Waste Intelligence
          </h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            {IS_LIVE_API ? 'Server demonstration dataset (data/supply_demand.json) for ' : 'Pilot-division demonstration figures derived strictly from registered plots in '}{ds.name} DS — not national market statistics.
          </p>
        </div>

        {/* Visual Supply vs Demand Comparison Bars & Salvage Flow */}
        <div className="grid gap-4 md:grid-cols-2">
          {supplyRows.map((row) => {
            const supPct = Math.max(8, Math.round((row.estimated_harvest_kg / maxKg) * 100));
            const demPct = Math.max(8, Math.round((row.demo_regional_demand_kg / maxKg) * 100));
            const isSurplus = row.balance_kg > 0;
            return (
              <LiquidGlassCard key={row.crop_id} className="p-5" elevationSize="small">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold">{row.crop_name}</h3>
                  <span
                    className={`text-xs font-semibold capitalize ${
                      isSurplus ? 'text-[#D8B45A]' : 'text-[#83B85C]'
                    }`}
                  >
                    {row.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="mt-4 space-y-2.5 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-[#F4F2E8]/70">Est. Pilot Harvest</span>
                      <span className="font-mono-tabular font-semibold text-[#83B85C]">
                        {row.estimated_harvest_kg.toLocaleString()} kg
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#168B61] to-[#83B85C] transition-all duration-500"
                        style={{ width: `${supPct}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-[#F4F2E8]/70">Demo Regional Demand</span>
                      <span className="font-mono-tabular font-semibold text-[#75B9D4]">
                        {row.demo_regional_demand_kg.toLocaleString()} kg
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#75B9D4] transition-all duration-500"
                        style={{ width: `${demPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-start gap-2 rounded-xl border border-white/10 bg-black/25 p-3 text-xs text-[#F4F2E8]/85">
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D8B45A]" />
                  <span>{row.salvage_guidance}</span>
                </div>
              </LiquidGlassCard>
            );
          })}
        </div>

        <LiquidGlassCard className="overflow-x-auto p-6" interactive={false}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/12 text-xs text-[#F4F2E8]/65">
              <tr>
                <th className="py-2.5 pr-4">Crop</th>
                <th className="py-2.5 pr-4 text-right">Pilot Acres</th>
                <th className="py-2.5 pr-4 text-right">Est. Harvest (kg)</th>
                <th className="py-2.5 pr-4 text-right">Demo Demand (kg)</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5">Zero-Waste / Salvage Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {supplyRows.map((row) => (
                <tr key={row.crop_id}>
                  <td className="py-3 pr-4 font-semibold">{row.crop_name}</td>
                  <td className="py-3 pr-4 text-right font-mono-tabular">{row.pilot_acres}</td>
                  <td className="py-3 pr-4 text-right font-mono-tabular">
                    {row.estimated_harvest_kg.toLocaleString()}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono-tabular">
                    {row.demo_regional_demand_kg.toLocaleString()}
                  </td>
                  <td className="py-3 pr-4 capitalize text-[#D8B45A]">
                    {row.status.replace(/_/g, ' ')}
                  </td>
                  <td className="py-3 text-xs text-[#F4F2E8]/80">{row.salvage_guidance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </LiquidGlassCard>
      </div>
    );
  }

  const exportCsv = () => {
    const rows = [
      ['Report Type', reportCategory],
      ['Authorized Jurisdiction', `${ds.name} DS, ${ds.district_name}`],
      ['Generated Timestamp', new Date().toISOString()],
      ['Registered Farmers', String(kpis.registered_farmers)],
      ['Registered Plots', IS_LIVE_API ? 'not available' : String(kpis.registered_plots)],
      ['Total Cultivated Acres', IS_LIVE_API ? 'not available' : String(kpis.total_cultivated_acres)],
      ['Pending Damage Reports', String(kpis.pending_damage_reports)],
      ['Estimated Water Saved (L)', String(kpis.estimated_water_saved_litres)],
      ['Estimated Savings (LKR)', String(kpis.estimated_lkr_saved)],
      [],
      ['Plot Name', 'Crop', 'Area', 'Unit', 'Farmer Stage'],
      ...plots.map((p) => [
        p.plot_name,
        p.crop_id,
        String(p.area_value),
        p.area_unit,
        p.farmer_reported_stage,
      ]),
    ];

    const csvContent = rows
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `team-nova-${ds.id}-report.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const generateAiExecutiveSummary = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiRequest<{ summary: string }>('/api/ai/officer-brief', {
        method: 'POST',
        body: JSON.stringify({
          ds_division_id: ds.id,
          report_type: reportCategory,
          language: lang,
        }),
      });
      setAiSummary(res.summary);
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  };

  const reportCategories = [
    'Farmer Registration Report',
    'Crop Distribution Report',
    'Cultivation Progress Report',
    'Weather Impact Report',
    'Disaster Damage Report',
    'Environmental Sustainability Report',
    'Agricultural Activity Report',
    'SMS Communication Report',
  ];

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Intelligent Report Generation Centre</h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            Unified reports generated from live authorized dashboard figures — zero fabricated seals or modified statistics.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-semibold hover:bg-white/20"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white hover:bg-[#199e6f]"
          >
            <Printer className="h-4 w-4" />
            <span>Print-Friendly PDF</span>
          </button>
        </div>
      </div>

      <FocusDepthGroup className="no-print grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {reportCategories.map((cat) => (
          <LiquidGlassCard
            key={cat}
            elevationSize="small"
            selected={reportCategory === cat}
            onClick={() => setReportCategory(cat)}
            className="p-3.5 text-xs font-medium"
          >
            <div className="flex items-center gap-2 pr-5">
              <FileText className="h-4 w-4 shrink-0 text-[#D8B45A]" />
              <span className="leading-snug">{cat}</span>
            </div>
          </LiquidGlassCard>
        ))}
      </FocusDepthGroup>

      <LiquidGlassCard className="print-only-card p-6" emphasis="elevated" interactive={false}>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/12 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#D8B45A]">
              <FileText className="h-4 w-4" />
              <span>Authorized Jurisdiction: {ds.name} DS, {ds.district_name}</span>
            </div>
            <h3 className="mt-1 font-display text-2xl font-bold">{reportCategory}</h3>
            <p className="mt-1 text-xs text-[#F4F2E8]/65">
              Generated: {new Date().toLocaleString()} · Source: Team Nova Jurisdiction Store (Demo Pilot)
            </p>
          </div>
          <button
            type="button"
            onClick={generateAiExecutiveSummary}
            disabled={aiLoading}
            className="no-print inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#83B85C]/45 bg-[#168B61]/25 px-4 text-xs font-semibold text-white hover:bg-[#168B61]/45"
          >
            <Sparkles className="h-4 w-4 text-[#83B85C]" />
            <span>{aiLoading ? 'Summarizing...' : 'Create simulated summary'}</span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="font-mono-tabular text-xl font-bold">{kpis.registered_farmers}</p>
            <p className="text-xs text-[#F4F2E8]/65">{IS_LIVE_API ? 'Registered farmers' : `${tr('Farmers')} (${farmers.length} ${tr('listed')})`}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="font-mono-tabular text-xl font-bold">{IS_LIVE_API ? '—' : `${kpis.total_cultivated_acres} ac`}</p>
            <p className="text-xs text-[#F4F2E8]/65">Cultivated Area</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="font-mono-tabular text-xl font-bold">{reports.length}</p>
            <p className="text-xs text-[#F4F2E8]/65">Damage Reports</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="font-mono-tabular text-xl font-bold">{smsLogs.length}</p>
            <p className="text-xs text-[#F4F2E8]/65">{IS_LIVE_API ? 'SMS Alerts' : 'SMS Dry-Run Logs'}</p>
          </div>
        </div>

        {aiError && <p className="mt-4 text-xs text-rose-300">{aiError}</p>}

        {aiSummary && (
          <div className="mt-5 rounded-xl border border-[#83B85C]/35 bg-[#168B61]/15 p-4 text-sm">
            <p className="text-xs font-semibold text-[#83B85C]">
              SIMULATED summary — figures unmodified, no AI request made
            </p>
            <div className="mt-2 whitespace-pre-line leading-relaxed">{aiSummary}</div>
          </div>
        )}

        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/12 text-[#F4F2E8]/65">
              <tr>
                <th className="py-2 pr-3">Plot Name</th>
                <th className="py-2 pr-3">Crop</th>
                <th className="py-2 pr-3">GN Division</th>
                <th className="py-2 pr-3">Stage</th>
                <th className="py-2 text-right">Area</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {plots.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3 font-medium">{p.plot_name}</td>
                  <td className="py-2.5 pr-3 capitalize">{p.crop_id}</td>
                  <td className="py-2.5 pr-3">{p.gn_division_id}</td>
                  <td className="py-2.5 pr-3">{p.farmer_reported_stage}</td>
                  <td className="py-2.5 text-right font-mono-tabular">
                    {p.area_value} {p.area_unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </LiquidGlassCard>
    </div>
  );
};
