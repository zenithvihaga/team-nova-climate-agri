/** @jsxImportSource ../../i18n/auto */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, PhoneCall, RotateCcw, ShieldAlert } from 'lucide-react';
import { LiquidGlassCard } from '../LiquidGlassCard';
import { GlassDropdown } from '../ui/GlassDropdown';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';
import { useEnvironment } from '../../context/EnvironmentContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import type { ClaimSlip } from '../../lib/liveAdapter';
import { buildSosMessage, localCropLabel, plotAcres } from '../../lib/sosMessage';
import { DamageReport, FarmPlot, WeatherData } from '../../types/app';

export const DisasterRescueView: React.FC<{
  plots: FarmPlot[];
  weather: WeatherData | null;
  reports: DamageReport[];
  onReportSubmitted: () => void;
}> = ({ plots, weather, reports, onReportSubmitted }) => {
  const { emergencyMode, setEmergencyMode } = useEnvironment();
  const { t, lang } = useLanguage();
  const [checklist, setChecklist] = useState<Record<string, boolean>>({
    drain: false,
    fertilizer: false,
    harvest: false,
    contacts: false,
  });

  const [plotId, setPlotId] = useState(plots[0]?.id || '');
  useEffect(() => {
    if (!plotId && plots[0]) setPlotId(plots[0].id);
  }, [plots, plotId]);
  const [category, setCategory] = useState('flood_inundation');
  const [severity, setSeverity] = useState('high');
  const [description, setDescription] = useState('');
  // Until the farmer types, the description follows the auto-generated SOS text.
  const [descriptionEdited, setDescriptionEdited] = useState(false);
  const [isSos, setIsSos] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [photo, setPhoto] = useState<{ base64: string; mime: string } | null>(null);
  const [slip, setSlip] = useState<ClaimSlip | null>(null);
  const [acresInput, setAcresInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Starts at the whole plot, and the farmer can correct it before sending.
  const selectedPlot = plots.find((p) => p.id === plotId);
  const acresAffected = acresInput || (selectedPlot ? String(plotAcres(selectedPlot)) : '');

  const selectPlot = (id: string) => {
    setPlotId(id);
    setAcresInput('');
  };

  const autoDescription = useMemo(
    () =>
      selectedPlot
        ? buildSosMessage({
            plotName: selectedPlot.plot_name,
            cropId: selectedPlot.crop_id,
            acres: acresAffected,
            category,
            severity,
            lang,
          })
        : '',
    [selectedPlot, acresAffected, category, severity, lang]
  );
  const descriptionValue = descriptionEdited ? description : autoDescription;

  const choosePhoto = (file?: File) => {
    setPhoto(null);
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Choose a JPEG, PNG or WebP photo smaller than 5 MB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => setPhoto({ base64: String(reader.result).split(',')[1] || '', mime: file.type });
    reader.readAsDataURL(file);
  };

  const showClaimSlip = async (reportId: string) => {
    setError(null);
    try {
      setSlip(await apiRequest<ClaimSlip>(`/api/farmer/damage-reports/${reportId}/claim-slip`));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plotId || !descriptionValue.trim()) {
      setError('Select a plot and describe the crop damage.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ report: DamageReport }>('/api/farmer/damage-reports', {
        method: 'POST',
        body: JSON.stringify({
          plot_id: plotId,
          category,
          reported_severity: severity,
          description: descriptionValue,
          is_sos: isSos,
          has_photo: IS_LIVE_API ? Boolean(photo) : hasPhoto,
          photo_base64: photo?.base64,
          photo_mime: photo?.mime,
          acres_affected: Number(acresAffected),
        }),
      });
      setConfirmedRef(res.report.reference_number);
      setDescription('');
      setDescriptionEdited(false);
      setIsSos(false);
      setPhoto(null);
      setAcresInput('');
      onReportSubmitted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Disaster Protection & Rescue Centre</h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            72-hour flood & storm preparedness, verified Sri Lankan emergency hotlines, and crop damage reporting.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEmergencyMode(!emergencyMode)}
          className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition ${
            emergencyMode
              ? 'bg-amber-400 text-[#06141B]'
              : 'border border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
          }`}
        >
          <AlertOctagon className="h-4 w-4" />
          <span>{emergencyMode ? 'Exit Emergency Clarity Mode' : t('emergency_mode')}</span>
        </button>
      </div>

      {/* Risk & Emergency Hotlines */}
      <div className="grid gap-6 lg:grid-cols-12">
        <LiquidGlassCard className="p-6 lg:col-span-7" emphasis={weather?.deterministic_risk.flood_risk === 'severe' ? 'alert' : 'default'}>
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">
              Deterministic Risk Status ({weather?.ds_division_name || 'Division'})
            </h3>
            <span className="font-mono-tabular text-sm font-bold text-amber-300 uppercase">
              {IS_LIVE_API ? 'Climate Risk' : 'Flood Risk'}:{' '}
              {!weather
                ? 'unavailable'
                : weather.deterministic_risk.display_label ??
                  (weather.deterministic_risk.flood_risk === 'unknown' ? 'not assessed' : `${weather.deterministic_risk.flood_risk} (simulated)`)}
            </span>
          </div>
          <p className="mt-2 text-sm text-[#F4F2E8]/85">
            {weather?.deterministic_risk.agricultural_guidance.rain_protection}
          </p>
          <p className="mt-3 text-xs text-[#F4F2E8]/65">
            {weather?.deterministic_risk.official_warning_notice}
          </p>

          <div className="mt-5 border-t border-white/12 pt-4">
            <h4 className="text-sm font-semibold text-[#D8B45A]">72-Hour Preparedness Checklist</h4>
            <div className="mt-3 space-y-2.5 text-sm">
              {[
                { key: 'drain', label: 'Clear paddy bund spillways and raised bed perimeter channels' },
                { key: 'fertilizer', label: 'Delay urea / NPK top-dressing until heavy rainfall passes' },
                { key: 'harvest', label: 'Move harvested produce and seed bags onto elevated dry pallets' },
                { key: 'contacts', label: 'Verify local GN & Agricultural Instructor contact availability' },
              ].map((item) => (
                <label key={item.key} className="flex min-h-10 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[item.key])}
                    onChange={(e) =>
                      setChecklist((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="h-5 w-5 rounded accent-[#168B61]"
                  />
                  <span className={checklist[item.key] ? 'line-through opacity-60' : ''}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          </div>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-[#D8B45A]">
            <PhoneCall className="h-5 w-5" />
            <h3 className="font-display text-lg font-semibold">Verified Sri Lankan Contacts</h3>
          </div>
          <div className="mt-4 space-y-3 text-sm">
            <div className="rounded-xl border border-white/12 bg-black/25 p-3.5">
              <p className="font-semibold">Disaster Management Centre (DMC)</p>
              <p className="font-mono-tabular text-lg font-bold text-amber-300">117</p>
              <p className="text-xs text-[#F4F2E8]/70">24/7 National Emergency & Flood Dispatch</p>
            </div>
            <div className="rounded-xl border border-white/12 bg-black/25 p-3.5">
              <p className="font-semibold">Dept. of Agriculture Advisory Helpline</p>
              <p className="font-mono-tabular text-lg font-bold text-[#83B85C]">1920</p>
              <p className="text-xs text-[#F4F2E8]/70">Crop protection & technical officer guidance</p>
            </div>
            <div className="rounded-xl border border-white/12 bg-black/25 p-3.5">
              <p className="font-semibold">Police & Ambulance Emergency</p>
              <p className="font-mono-tabular text-base font-bold text-[#75B9D4]">119 / 1990</p>
            </div>
          </div>
        </LiquidGlassCard>
      </div>

      {/* Crop Damage Report & SOS */}
      <LiquidGlassCard className="p-6" emphasis="elevated">
        <h3 className="font-display text-xl font-bold">{t('submit_damage')} / SOS Request</h3>
        <p className="mt-1 text-xs text-[#F4F2E8]/70">
          Important: Submitting an SOS request flags your report for officer review in Team Nova, but does not guarantee automatic emergency rescue dispatch. Always call 117 for life-threatening emergencies.
        </p>

        {confirmedRef && (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#83B85C]/50 bg-[#168B61]/25 p-4 text-sm">
            <CheckCircle2 className="h-5 w-5 text-[#83B85C] shrink-0" />
            <div>
              <p className="font-semibold">Damage Report Submitted Successfully</p>
              <p className="text-xs text-[#F4F2E8]/85">
                Reference Number: <span className="font-mono-tabular font-bold">{confirmedRef}</span>
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-400/40 bg-rose-950/60 p-3 text-sm text-rose-100">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-3">
          {plots.length > 0 && (
            <div className="sm:col-span-3">
              <p className="mb-1.5 text-xs text-[#F4F2E8]/75">
                <span>Quick pick your plot</span> · <span>Tap a plot to fill the crop and acres</span>
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Quick pick plot">
                {plots.map((p) => {
                  const active = p.id === plotId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectPlot(p.id)}
                      className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#83B85C] ${
                        active
                          ? 'border-[#83B85C]/70 bg-[#168B61]/30 text-white'
                          : 'border-white/15 bg-black/25 text-[#F4F2E8]/85 hover:border-white/30'
                      }`}
                    >
                      <CropBotanicalAsset cropId={p.crop_id} size="xs" animated={false} />
                      <span className="min-w-0">
                        <span className="block font-semibold">{p.plot_name}</span>
                        <span className="block text-xs text-[#F4F2E8]/70">
                          {localCropLabel(p.crop_id, lang)} · {plotAcres(p)} <span>acres</span>
                        </span>
                      </span>
                      {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#83B85C]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-xs text-[#F4F2E8]/75">Affected Plot</label>
            <GlassDropdown
              value={plotId}
              onChange={selectPlot}
              ariaLabel="Affected Plot"
              placeholder="Select affected plot"
              options={plots.map((p) => ({
                value: p.id,
                label: p.plot_name,
                sublabel: `${p.crop_id} · ${p.area_value} ${p.area_unit}`,
                icon: <CropBotanicalAsset cropId={p.crop_id} size="xs" animated={false} />,
              }))}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#F4F2E8]/75">Damage Category</label>
            <GlassDropdown
              value={category}
              onChange={setCategory}
              ariaLabel="Damage Category"
              options={[
                { value: 'flood_inundation', label: 'Flood Inundation' },
                { value: 'wind_lodging', label: 'Wind Lodging' },
                { value: 'disease_outbreak', label: 'Disease Outbreak' },
                { value: 'drought_stress', label: 'Drought Stress' },
                { value: 'landslide_erosion', label: 'Slope Erosion' },
              ]}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#F4F2E8]/75">Reported Severity</label>
            <GlassDropdown
              value={severity}
              onChange={setSeverity}
              ariaLabel="Reported Severity"
              align="right"
              options={[
                { value: 'critical', label: 'Critical' },
                { value: 'high', label: 'High' },
                { value: 'moderate', label: 'Moderate' },
                { value: 'low', label: 'Low' },
              ]}
            />
          </div>

          {IS_LIVE_API && (
          <div>
            <label className="block text-xs text-[#F4F2E8]/75">Acres affected</label>
            <input
              type="number"
              min="0.05"
              step="0.05"
              required
              aria-label="Acres affected"
              value={acresAffected}
              onChange={(e) => setAcresInput(e.target.value)}
              className="nova-input mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
            />
          </div>
          )}

          <div className="sm:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs text-[#F4F2E8]/75">Damage Description</label>
              {descriptionEdited ? (
                <button
                  type="button"
                  onClick={() => {
                    setDescriptionEdited(false);
                    setDescription('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#83B85C] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Use auto SOS message</span>
                </button>
              ) : autoDescription ? (
                <span className="text-xs text-[#83B85C]">Auto-filled. Edit if needed.</span>
              ) : null}
            </div>
            <textarea
              rows={3}
              required
              value={descriptionValue}
              onChange={(e) => {
                setDescription(e.target.value);
                setDescriptionEdited(true);
              }}
              placeholder="Describe water depth, affected crop area, and immediate needs..."
              className="nova-input mt-1 w-full rounded-xl border border-white/15 bg-black/35 p-3 text-sm text-white"
            />
          </div>

          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-5 text-sm">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={isSos}
                  onChange={(e) => setIsSos(e.target.checked)}
                  className="h-5 w-5 accent-rose-500"
                />
                <span className="font-medium text-rose-200">Flag as SOS Urgent Assistance</span>
              </label>

              {IS_LIVE_API ? (
              <label className="flex min-h-12 cursor-pointer flex-wrap items-center gap-2">
                <span>Field photo (optional)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => choosePhoto(e.target.files?.[0])}
                  className="max-w-full text-xs"
                />
              </label>
              ) : (
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasPhoto}
                  onChange={(e) => setHasPhoto(e.target.checked)}
                  className="h-5 w-5 accent-[#168B61]"
                />
                <span>Attach field photo evidence</span>
              </label>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`inline-flex min-h-12 items-center gap-2 rounded-xl px-6 text-sm font-semibold text-white ${
                isSos ? 'bg-rose-600 hover:bg-rose-500' : 'bg-[#168B61] hover:bg-[#199e6f]'
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              <span>{submitting ? 'Submitting...' : isSos ? t('send_sos') : t('submit_damage')}</span>
            </button>
          </div>
        </form>

        {IS_LIVE_API && (
          <p className="mt-3 text-xs text-[#F4F2E8]/70">
            The server receives your description, plot crop, acres affected and photo. Category, severity and the SOS flag are kept on this device only.
          </p>
        )}

        {slip && (
          <div className="print-only-card mt-5 rounded-xl border border-[#D8B45A]/45 bg-black/35 p-4 text-sm">
            <p className="text-xs font-bold uppercase text-amber-300">
              Prototype claim slip — requires officer verification, not a government document
            </p>
            <p className="mt-2 font-mono-tabular">Report #{slip.report_id} · {slip.ds_name_en} ({slip.ds_id})</p>
            <p>Farmer: {slip.farmer_name ?? 'Name not recorded'}{slip.gn_name ? ` · ${slip.gn_name}` : ''}</p>
            <p>Crop: {slip.crop_id ?? 'not stated'} · Acres affected: {slip.acres_affected ?? 'not stated'}</p>
            <p>Triage priority: {slip.triage_priority ?? 'awaiting assessment'}</p>
            <p>Reported: {new Date(slip.reported_at).toLocaleString()}</p>
            <div className="no-print mt-3 flex gap-2">
              <button type="button" onClick={() => window.print()} className="min-h-12 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white">
                Print
              </button>
              <button type="button" onClick={() => setSlip(null)} className="min-h-12 rounded-xl border border-white/20 px-4 text-xs">
                Close
              </button>
            </div>
          </div>
        )}

        {reports.length > 0 && (
          <div className="mt-6 border-t border-white/12 pt-5">
            <h4 className="text-sm font-semibold">Recent Submitted Reports</h4>
            <div className="mt-3 space-y-2">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-3 text-xs"
                >
                  <div>
                    <span className="font-mono-tabular font-bold text-[#D8B45A]">
                      {r.reference_number}
                    </span>{' '}
                    · {r.plot_name} · {r.category.replace(/_/g, ' ')}
                    <p className="mt-1 text-[#F4F2E8]/75">{r.description}</p>
                  </div>
                  <span className="capitalize text-[#83B85C]">
                    Status: {r.officer_status.replace(/_/g, ' ')}
                  </span>
                  {IS_LIVE_API && (
                    <button
                      type="button"
                      onClick={() => showClaimSlip(r.id)}
                      className="min-h-12 rounded-xl border border-[#D8B45A]/45 bg-[#D8B45A]/15 px-3 text-xs font-medium"
                    >
                      View claim slip
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </LiquidGlassCard>
    </div>
  );
};
