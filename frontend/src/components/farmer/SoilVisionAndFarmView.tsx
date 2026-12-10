/** @jsxImportSource ../../i18n/auto */
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Box, Check, Layers, MapPin, Plus, Sparkles, Sprout, Upload } from 'lucide-react';
import { FocusDepthGroup, LiquidGlassCard } from '../LiquidGlassCard';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';
import { GlassDropdown } from '../ui/GlassDropdown';
import { useEnvironment } from '../../context/EnvironmentContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import { AuthUser, CropCatalogItem, DSDivision, FarmPlot } from '../../types/app';
import { CostBreakdown } from './CostBreakdown';

const LazyInteractiveCrop3D = lazy(() =>
  import('./InteractiveCrop3D').then((m) => ({ default: m.InteractiveCrop3D }))
);

interface SoilVisionResult {
  source_mode: string;
  model: string;
  visible_characteristics: string[];
  suitable_crop_suggestions: string[];
  preparation_guidance: string[];
  important_uncertainties: string;
  soil_testing_recommendation: string;
}

const STAGE_OPTIONS = [
  { value: 'Seedling', label: 'Seedling / Nursery' },
  { value: 'Vegetative', label: 'Vegetative Growth' },
  { value: 'Flowering', label: 'Flowering / Panicle Initiation' },
  { value: 'Mature', label: 'Mature / Near Harvest' },
];

const IRRIGATION_OPTIONS = [
  { value: 'Rain-fed', label: 'Rain-fed' },
  { value: 'Canal Gravity', label: 'Canal / Gravity' },
  { value: 'Alternate Wetting & Drying (Bund)', label: 'Alternate Wetting & Drying (AWD)' },
  { value: 'Drip Line', label: 'Drip Line' },
  { value: 'Solar Drip', label: 'Solar Drip' },
  { value: 'Micro-Sprinkler', label: 'Micro-Sprinkler' },
];

export const SoilVisionAndFarmView: React.FC<{
  user: AuthUser;
  plots: FarmPlot[];
  crops: CropCatalogItem[];
  activePlotId?: string;
  disasterActive?: boolean;
  onSelectPlot: (id: string) => void;
  onPlotAdded: (newPlot?: FarmPlot) => void;
}> = ({ user, plots, crops, activePlotId, disasterActive = false, onSelectPlot, onPlotAdded }) => {
  const { lang } = useLanguage();
  const { emergencyMode } = useEnvironment();
  const [showAddPlot, setShowAddPlot] = useState(plots.length === 0);
  const [plotName, setPlotName] = useState('');
  const [cropId, setCropId] = useState('paddy');
  const [season, setSeason] = useState<'Maha' | 'Yala'>('Maha');
  const [areaVal, setAreaVal] = useState('1.0');
  const [areaUnit, setAreaUnit] = useState<'acres' | 'hectares'>('acres');
  const [plantingDate, setPlantingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [growthStage, setGrowthStage] = useState('Seedling');
  const [irrigation, setIrrigation] = useState('Drip Line');
  const [gnDivisionId, setGnDivisionId] = useState(user.gn_division_id || '');
  const [dsInfo, setDsInfo] = useState<DSDivision | null>(null);
  const [savingPlot, setSavingPlot] = useState(false);
  const [plotError, setPlotError] = useState<string | null>(null);
  const [plotSuccess, setPlotSuccess] = useState<string | null>(null);
  const [show3DPreview, setShow3DPreview] = useState(false);

  // Beginner Soil Vision state
  const [soilArea, setSoilArea] = useState('1.0');
  const [experience, setExperience] = useState('Beginner');
  const [budget, setBudget] = useState('50000');
  const [preferredCrop, setPreferredCrop] = useState('chilli');
  const [soilPreview, setSoilPreview] = useState<string | null>(null);
  const [soilBase64, setSoilBase64] = useState<string | null>(null);
  const [soilMime, setSoilMime] = useState('image/jpeg');
  const [soilLoading, setSoilLoading] = useState(false);
  const [soilResult, setSoilResult] = useState<SoilVisionResult | null>(null);
  const [soilError, setSoilError] = useState<string | null>(null);

  useEffect(() => {
    if (plots.length === 0) {
      setShowAddPlot(true);
    }
  }, [plots.length]);

  useEffect(() => {
    apiRequest<{ ds_divisions: DSDivision[] }>('/api/geography')
      .then((geo) => {
        const matched = geo.ds_divisions.find((d) => d.id === user.ds_division_id) || null;
        setDsInfo(matched);
        if (!gnDivisionId && matched?.gn_divisions[0]) {
          setGnDivisionId(matched.gn_divisions[0].id);
        }
      })
      .catch(() => {
        // non-blocking
      });
  }, [user.ds_division_id, gnDivisionId]);

  const activePlot = plots.find((p) => p.id === activePlotId) || plots[0] || null;
  const allow3D = show3DPreview && !disasterActive && !emergencyMode;

  const handleAddPlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plotName.trim()) {
      setPlotError('Please enter a farm or plot name.');
      return;
    }
    setSavingPlot(true);
    setPlotError(null);
    setPlotSuccess(null);
    try {
      const res = await apiRequest<{ plot: FarmPlot }>('/api/farmer/plots', {
        method: 'POST',
        body: JSON.stringify({
          plot_name: plotName.trim(),
          crop_id: cropId,
          season,
          area_value: Math.max(0.1, Number(areaVal) || 1),
          area_unit: areaUnit,
          planting_date: plantingDate,
          growth_stage: growthStage,
          irrigation_method: irrigation,
          gn_division_id: gnDivisionId || user.gn_division_id,
        }),
      });
      setPlotName('');
      setShowAddPlot(false);
      setPlotSuccess(`Saved "${res.plot.plot_name}" (${res.plot.crop_id} · ${res.plot.season}).`);
      onPlotAdded(res.plot);
    } catch (err) {
      setPlotError((err as Error).message);
    } finally {
      setSavingPlot(false);
    }
  };

  const handleSoilUpload = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setSoilError('Please upload a JPEG, PNG, or WebP soil photo.');
      return;
    }
    setSoilError(null);
    setSoilMime(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      setSoilPreview(url);
      setSoilBase64(url.split(',')[1] || '');
    };
    reader.readAsDataURL(file);
  };

  const loadSampleSoil = async () => {
    setSoilError(null);
    // Live mode uses the test soil photo recorded for the farmer's district.
    const liveSample =
      user.district_id === 'anuradhapura' ? 'soil_01' : user.district_id === 'nuwara_eliya' ? 'soil_03' : 'soil_02';
    const res = await fetch(
      IS_LIVE_API ? `/samples/${liveSample}.jpg` : '/src/assets/images/crop_highland_root_1796669306755.jpg'
    );
    const blob = await res.blob();
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      setSoilPreview(url);
      setSoilMime(blob.type || 'image/jpeg');
      setSoilBase64(url.split(',')[1] || '');
    };
    reader.readAsDataURL(blob);
  };

  const runSoilVision = async () => {
    if (!soilBase64) {
      setSoilError('Upload a soil photograph or load the demonstration soil photo first.');
      return;
    }
    setSoilLoading(true);
    setSoilError(null);
    try {
      const res = await apiRequest<SoilVisionResult>('/api/ai/soil-vision', {
        method: 'POST',
        body: JSON.stringify({
          image_base64: soilBase64,
          mime_type: soilMime,
          location_name: `${dsInfo?.name || user.ds_division_id}, ${user.district_id}`,
          land_area_acres: Number(soilArea) || 1,
          experience_level: experience,
          budget_rs: Number(budget),
          preferred_crop: preferredCrop,
          language: lang,
        }),
      });
      setSoilResult(res);
    } catch (err) {
      setSoilError((err as Error).message);
    } finally {
      setSoilLoading(false);
    }
  };

  const refCrop = crops.find((c) => c.id === preferredCrop);

  return (
    <div className="space-y-8">
      {/* My Farm Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">My Farm & Crop Registration</h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            {plots.length === 0
              ? 'No crops are registered yet. Register your actual plot and crop below to personalize your dashboard.'
              : 'Manage your registered cultivation plots, switch active plot context, or inspect an illustrative 3D farm view.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddPlot((v) => !v)}
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#168B61] px-4 text-sm font-semibold text-white hover:bg-[#199e6f]"
        >
          <Plus className="h-4 w-4" />
          <span>{showAddPlot ? 'Hide Form' : 'Register New Plot'}</span>
        </button>
      </div>

      {plotSuccess && (
        <div className="rounded-xl border border-[#83B85C]/45 bg-[#168B61]/20 px-4 py-3 text-sm text-[#F4F2E8]">
          {plotSuccess}
        </div>
      )}

      {/* Full Crop & Plot Registration Form */}
      {showAddPlot && (
        <LiquidGlassCard className="p-5 sm:p-6" emphasis="elevated" interactive={false}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-3">
            <div>
              <h3 className="font-display text-lg font-bold">Register Farm Plot & Crop</h3>
              <p className="text-xs text-[#F4F2E8]/70">
                Select your real crop — nothing is saved or applied to your dashboard until you submit.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#83B85C]">
              <MapPin className="h-3.5 w-3.5" />
              {dsInfo?.name || user.ds_division_id}, {user.district_id}
            </span>
          </div>

          <form onSubmit={handleAddPlot} className="mt-5 space-y-5">
            {/* Recognizable Crop Selection Cards */}
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#F4F2E8]/75">
                1. Choose Crop *
              </label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {crops.map((c) => {
                  const selected = cropId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCropId(c.id)}
                      aria-pressed={selected}
                      className={`relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                        selected
                          ? 'border-[#83B85C] bg-[#168B61]/28 text-white shadow-md'
                          : 'border-white/14 bg-white/5 text-[#F4F2E8]/85 hover:border-white/30 hover:bg-white/10'
                      }`}
                    >
                      {selected && (
                        <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#83B85C] text-[#06141B]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                      <CropBotanicalAsset cropId={c.id} size="sm" animated={false} />
                      <p className="mt-2 font-display text-sm font-bold">{c.name}</p>
                      <p className="text-[11px] text-[#F4F2E8]/70">
                        {c.sinhala_name} · {c.tamil_name}
                      </p>
                      <p className="mt-1 text-[10px] text-[#D8B45A]">
                        {c.duration_days_min}–{c.duration_days_max}d · {c.water_requirement} <span>water</span>
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Plot Details */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs text-[#F4F2E8]/75">Plot Name *</label>
                <input
                  type="text"
                  required
                  value={plotName}
                  onChange={(e) => setPlotName(e.target.value)}
                  placeholder="e.g. North Ridge Plot 1"
                  className="nova-input mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">GN Division</label>
                {dsInfo && dsInfo.gn_divisions.length > 0 ? (
                  <GlassDropdown
                    ariaLabel="GN Division"
                    value={gnDivisionId}
                    onChange={setGnDivisionId}
                    options={dsInfo.gn_divisions.map((gn) => ({
                      value: gn.id,
                      label: gn.name,
                    }))}
                  />
                ) : (
                  <input
                    type="text"
                    value={gnDivisionId}
                    onChange={(e) => setGnDivisionId(e.target.value)}
                    className="nova-input mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs text-[#F4F2E8]/75">Land Area *</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={areaVal}
                    onChange={(e) => setAreaVal(e.target.value)}
                    className="nova-input min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
                  />
                  <div className="w-24 shrink-0">
                    <GlassDropdown
                      ariaLabel="Select area unit"
                      value={areaUnit}
                      onChange={(v) => setAreaUnit(v as 'acres' | 'hectares')}
                      align="right"
                      options={[
                        { value: 'acres', label: 'Ac' },
                        { value: 'hectares', label: 'Ha' },
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Cultivation Season *</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Maha', 'Yala'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSeason(s)}
                      className={`min-h-11 rounded-xl border text-xs font-semibold transition ${
                        season === s
                          ? 'border-[#83B85C] bg-[#168B61] text-white'
                          : 'border-white/15 bg-white/5 text-[#F4F2E8]/80 hover:bg-white/10'
                      }`}
                    >
                      {s} Season
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#F4F2E8]/75">Planting Date</label>
                <input
                  type="date"
                  value={plantingDate}
                  onChange={(e) => setPlantingDate(e.target.value)}
                  className="nova-input mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Current Growth Stage</label>
                <GlassDropdown
                  ariaLabel="Current growth stage"
                  value={growthStage}
                  onChange={setGrowthStage}
                  align="right"
                  options={STAGE_OPTIONS}
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-2">
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Irrigation Method</label>
                <GlassDropdown
                  ariaLabel="Irrigation method"
                  value={irrigation}
                  onChange={setIrrigation}
                  options={IRRIGATION_OPTIONS}
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingPlot}
                  className="min-h-11 w-full rounded-xl bg-[#168B61] px-5 text-sm font-semibold text-white hover:bg-[#199e6f] disabled:opacity-50"
                >
                  {savingPlot ? 'Saving Plot...' : 'Save Farm Plot'}
                </button>
              </div>
            </div>

            {plotError && <p className="text-xs text-rose-300">{plotError}</p>}
          </form>
        </LiquidGlassCard>
      )}

      {/* Registered Plots List or Neutral Empty State */}
      {plots.length === 0 ? (
        <LiquidGlassCard className="p-6 text-center" interactive={false}>
          <Sprout className="mx-auto h-9 w-9 text-[#83B85C]" />
          <h3 className="mt-3 font-display text-lg font-bold">No Registered Crops Yet</h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-[#F4F2E8]/75">
            Team Nova keeps your workspace neutral until you add an actual cultivation plot above. No default crop is assumed on your behalf.
          </p>
        </LiquidGlassCard>
      ) : (
        <div className="space-y-6">
          <FocusDepthGroup className="grid gap-4 md:grid-cols-2">
            {plots.map((p) => {
              const active = p.id === activePlot?.id;
              return (
                <LiquidGlassCard
                  key={p.id}
                  elevationSize="standard"
                  selected={active}
                  onClick={() => onSelectPlot(p.id)}
                  className="p-5"
                >
                  <div className="flex items-start justify-between gap-3 pr-6">
                    <div className="flex items-start gap-3">
                      <CropBotanicalAsset cropId={p.crop_id} size="sm" animated={false} />
                      <div>
                        <p className="text-xs text-[#D8B45A] capitalize">
                          {p.crop_id} · {p.season} Season
                        </p>
                        <h3 className="mt-0.5 font-display text-lg font-semibold">{p.plot_name}</h3>
                        <p className="mt-0.5 text-xs text-[#F4F2E8]/70">
                          {p.ds_division_id} · {p.gn_division_id}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-tabular text-sm font-bold">
                      {p.area_value} {p.area_unit}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-xs text-[#F4F2E8]/80">
                    <p>
                      <strong>Stage:</strong> {p.farmer_reported_stage}
                    </p>
                    <p>
                      <strong>Planted:</strong> {p.planting_date}
                    </p>
                    <p>
                      <strong>Irrigation:</strong> {p.irrigation_method}
                    </p>
                    <p className="capitalize">
                      <strong>Check:</strong> {p.verified_measurement_status.replace(/_/g, ' ')}
                    </p>
                  </div>
                </LiquidGlassCard>
              );
            })}
          </FocusDepthGroup>

          {/* Optional Lazy-Loaded Interactive 3D Plot Preview with 2D Fallback */}
          {activePlot && (
            <LiquidGlassCard className="p-5 sm:p-6" interactive={false}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#D8B45A]">Active Plot Visualization</p>
                  <h3 className="font-display text-lg font-bold capitalize">
                    {activePlot.plot_name} · {activePlot.crop_id} ({activePlot.season})
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={disasterActive || emergencyMode}
                  onClick={() => setShow3DPreview((v) => !v)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 text-xs font-semibold hover:bg-white/20 disabled:opacity-50"
                >
                  <Box className="h-4 w-4 text-[#83B85C]" />
                  <span>
                    {disasterActive || emergencyMode
                      ? '2D Safe View (Emergency Active)'
                      : allow3D
                      ? 'Switch to 2D Botanical View'
                      : 'Open Interactive 3D View'}
                  </span>
                </button>
              </div>

              <div className="mt-4">
                {allow3D ? (
                  <Suspense
                    fallback={
                      <div className="flex h-52 items-center justify-center rounded-xl border border-white/12 bg-black/25 text-xs text-[#F4F2E8]/70">
                        Loading interactive 3D farm scene...
                      </div>
                    }
                  >
                    <LazyInteractiveCrop3D
                      cropId={activePlot.crop_id}
                      disasterPaused={disasterActive || emergencyMode}
                    />
                  </Suspense>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/12 bg-black/25 p-4">
                    <div className="flex items-center gap-4">
                      <CropBotanicalAsset cropId={activePlot.crop_id} size="md" animated={!disasterActive} />
                      <div className="space-y-1 text-xs">
                        <p className="font-display text-base font-bold capitalize">
                          {activePlot.crop_id} · {activePlot.farmer_reported_stage}
                        </p>
                        <p className="text-[#F4F2E8]/75">
                          Expected window: {activePlot.expected_stage}
                        </p>
                        <p className="text-[#75B9D4]">
                          {activePlot.ai_observed_note}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] text-[#F4F2E8]/60">
                      Lightweight 2D plot preview active
                    </span>
                  </div>
                )}
              </div>
            </LiquidGlassCard>
          )}
        </div>
      )}

      {/* Beginner Farmer Mode & Soil Vision */}
      <LiquidGlassCard className="p-6" emphasis="elevated" interactive={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-4">
          <div>
            <p className="text-xs text-[#83B85C]">Beginner Farmer Mode & Soil Vision</p>
            <h3 className="mt-1 font-display text-xl font-bold">
              {IS_LIVE_API ? 'Evaluate new cultivation land (soil vision)' : 'Evaluate new cultivation land (simulated soil vision)'}
            </h3>
          </div>
          <Layers className="h-5 w-5 text-[#D8B45A]" />
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#F4F2E8]/75">Available Acres</label>
                <input
                  type="number"
                  step="0.2"
                  value={soilArea}
                  onChange={(e) => setSoilArea(e.target.value)}
                  className="nova-input mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
                />
              </div>
              {IS_LIVE_API ? (
              <div>
                <label className="block text-xs text-[#F4F2E8]/75">Budget (Rs.)</label>
                <input
                  type="number"
                  min="1"
                  step="1000"
                  aria-label="Budget in rupees"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="nova-input mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white"
                />
              </div>
              ) : (
              <div>
                <label className="mb-1 block text-xs text-[#F4F2E8]/75">Experience</label>
                <GlassDropdown
                  ariaLabel="Farming experience level"
                  value={experience}
                  onChange={setExperience}
                  align="right"
                  options={[
                    { value: 'Beginner', label: 'First-time Farmer' },
                    { value: 'Intermediate', label: '1–3 Seasons' },
                  ]}
                />
              </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#F4F2E8]/75">Preferred Crop Interest</label>
              <GlassDropdown
                ariaLabel="Preferred crop interest"
                value={preferredCrop}
                onChange={setPreferredCrop}
                options={crops.map((c) => ({
                  value: c.id,
                  label: c.name,
                  sublabel: c.sinhala_name,
                  icon: <CropBotanicalAsset cropId={c.id} size="xs" animated={false} />,
                }))}
              />
            </div>

            {soilPreview && (
              <img
                src={soilPreview}
                alt="Surface soil sample"
                className="aspect-[4/3] w-full rounded-xl object-cover border border-white/15"
              />
            )}

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-medium hover:bg-white/20">
                <Upload className="h-4 w-4" />
                <span>Upload Soil Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleSoilUpload(e.target.files?.[0])}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={loadSampleSoil}
                className="min-h-11 rounded-xl border border-[#D8B45A]/40 bg-[#D8B45A]/15 px-3 text-xs font-medium"
              >
                Use Sample Soil
              </button>
            </div>

            <button
              type="button"
              disabled={soilLoading}
              onClick={runSoilVision}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#168B61] text-sm font-semibold text-white hover:bg-[#199e6f]"
            >
              <Sparkles className="h-4 w-4" />
              <span>{soilLoading ? 'Inspecting Soil Surface...' : 'Analyze Soil & Estimate Budget'}</span>
            </button>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {refCrop && (
              <div className="rounded-xl border border-white/12 bg-black/25 p-4 text-sm">
                <p className="text-xs text-[#D8B45A]">
                  Verified Catalog Baseline ({refCrop.name} · {soilArea} acres)
                </p>
                <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div>
                    <p className="font-mono-tabular text-lg font-bold">
                      LKR {Math.round(refCrop.estimated_cost_per_acre_lkr * (Number(soilArea) || 1)).toLocaleString()}
                    </p>
                    <p className="text-xs text-[#F4F2E8]/65">Est. Cultivation Budget</p>
                  </div>
                  <div>
                    <p className="font-mono-tabular text-lg font-bold">
                      {refCrop.duration_days_min}–{refCrop.duration_days_max} days
                    </p>
                    <p className="text-xs text-[#F4F2E8]/65">Expected Duration</p>
                  </div>
                  <div>
                    <p className="text-sm font-semibold capitalize">{refCrop.water_requirement}</p>
                    <p className="text-xs text-[#F4F2E8]/65">Water Need</p>
                  </div>
                </div>
                <div className="mt-3 border-t border-white/10 pt-3">
                  <p className="mb-1.5 text-xs text-[#F4F2E8]/65">Cost breakdown</p>
                  <CostBreakdown breakdown={refCrop.cost_breakdown_per_acre_lkr} acres={Number(soilArea) || 1} />
                </div>
              </div>
            )}

            {soilError && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-950/60 p-4 text-sm text-rose-100">
                {soilError}
              </div>
            )}

            {soilResult ? (
              <div className="space-y-3 text-sm">
                <p className="text-xs text-[#83B85C]">
                  {soilResult.source_mode === 'SIMULATED_DEMO' ? 'SIMULATED soil vision' : soilResult.source_mode.replace(/_/g, ' ')} · Visual characteristics only (not laboratory chemistry)
                </p>
                <div>
                  <h4 className="font-semibold text-[#D8B45A]">Visible Soil Features</h4>
                  <ul className="mt-1 list-disc pl-4 text-[#F4F2E8]/85">
                    {soilResult.visible_characteristics.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#83B85C]">Suitable Crop Options</h4>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-[#F4F2E8]/85">
                    {soilResult.suitable_crop_suggestions.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#75B9D4]">{IS_LIVE_API ? 'Season Cost Plan (estimate)' : 'Land Preparation Guidance'}</h4>
                  <ul className="mt-1 list-disc pl-4 text-[#F4F2E8]/85">
                    {soilResult.preparation_guidance.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-amber-400/35 bg-amber-950/35 p-3 text-xs text-amber-100">
                  <p>
                    <strong>Important Uncertainty:</strong> {soilResult.important_uncertainties}
                  </p>
                  <p className="mt-1">{soilResult.soil_testing_recommendation}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#F4F2E8]/65">
                {IS_LIVE_API
                  ? 'Upload a soil photo or use the sample. Photographs cannot determine pH or NPK; laboratory testing is advised.'
                  : 'Load the demonstration soil photo to see the workflow with sample budget and duration estimates. No Gemini request is made. Photographs cannot determine pH or NPK; laboratory testing is advised.'}
              </p>
            )}
          </div>
        </div>
      </LiquidGlassCard>
    </div>
  );
};
