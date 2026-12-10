import { useState } from 'react';
import { api, errorKey } from '../../api/client.js';
import PortalShell from '../../components/PortalShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../i18n/index.js';
import { compressImage } from '../../utils/image.js';

const SOIL_PRESETS = [
  { id: 'reddish_brown_earth', key: 'soil.preset_rbe', color: '#7c2d12' },
  { id: 'low_humic_gley', key: 'soil.preset_lhg', color: '#374151' },
  { id: 'red_yellow_podzolic', key: 'soil.preset_ryp', color: '#9a3412' },
];

function createSampleSoilBlob(soilId, color) {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 360, 240);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 60; i++) {
      ctx.beginPath();
      ctx.arc((i * 53) % 360, (i * 37) % 240, 4 + (i % 5), 0, Math.PI * 2);
      ctx.fill();
    }
    canvas.toBlob(
      (blob) => {
        const file = new File([blob], `${soilId}.jpg`, { type: 'image/jpeg' });
        resolve({ file, previewUrl: URL.createObjectURL(blob) });
      },
      'image/jpeg',
      0.85,
    );
  });
}

export default function BeginnerMode() {
  const { lang } = useAuth();
  const t = useT();

  const [photo, setPhoto] = useState(null);
  const [soilPreset, setSoilPreset] = useState('red_yellow_podzolic');
  const [budget, setBudget] = useState('75000');
  const [acres, setAcres] = useState('1');
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState(null);
  const [errKey, setErrKey] = useState(null);

  async function onFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setPhoto(compressed);
      setErrKey(null);
    } catch {
      setErrKey('errors.BAD_REQUEST');
    }
  }

  async function selectPreset(preset) {
    setSoilPreset(preset.id);
    setErrKey(null);
    const sample = await createSampleSoilBlob(preset.id, preset.color);
    setPhoto(sample);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!photo?.file || loading) return;
    setLoading(true);
    setErrKey(null);
    try {
      const data = await api('/api/crop-plan', {
        method: 'POST',
        form: {
          image: photo.file,
          soil_preset: soilPreset,
          budget_rs: Number(budget) || 50000,
          acres: Number(acres) || 1,
          lang,
        },
      });
      setPlan(data);
    } catch (err) {
      setErrKey(errorKey(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PortalShell titleKey="soil.title">
      <div className="space-y-5">
        <section className="agri-card p-4 sm:p-5">
          <h2 className="text-lg font-bold">{t('soil.title')}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 break-words">{t('soil.subtitle')}</p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {/* Sample Sri Lankan Soil Presets */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('soil.sample_presets')}
              </p>
              <div className="flex flex-wrap gap-2">
                {SOIL_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selectPreset(p)}
                    className={`agri-pill text-xs ${
                      soilPreset === p.id && photo
                        ? 'border-[#16a34a] bg-[#14532d]/10 text-[#14532d] dark:border-[#34D399] dark:text-[#34D399]'
                        : ''
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.color }} />
                    <span>{t(p.key)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="soil-photo" className="mb-1.5 block text-sm font-semibold">
                {t('soil.photo_label')}
              </label>
              <input
                id="soil-photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={onFileChange}
                className="agri-input py-2.5 file:mr-3 file:rounded-lg file:border-0 file:bg-[#14532d] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white dark:file:bg-[#34D399] dark:file:text-[#0B140E]"
              />
            </div>

            {photo?.previewUrl && (
              <div className="agri-subcard overflow-hidden p-2">
                <img src={photo.previewUrl} alt="" className="max-h-48 w-full rounded-lg object-contain" />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="soil-budget" className="mb-1.5 block text-sm font-semibold">
                  {t('soil.budget_label')}
                </label>
                <input
                  id="soil-budget"
                  type="number"
                  min="1000"
                  required
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="agri-input"
                />
              </div>
              <div>
                <label htmlFor="soil-acres" className="mb-1.5 block text-sm font-semibold">
                  {t('soil.acres_label')}
                </label>
                <input
                  id="soil-acres"
                  type="number"
                  step="0.25"
                  min="0.1"
                  required
                  value={acres}
                  onChange={(e) => setAcres(e.target.value)}
                  className="agri-input"
                />
              </div>
            </div>

            {errKey && (
              <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
                {t(errKey)}
              </p>
            )}

            <button type="submit" disabled={loading || !photo} className="agri-btn-primary">
              {loading && (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              {loading ? t('soil.submitting') : t('soil.submit_btn')}
            </button>
          </form>
        </section>

        {plan && (
          <section className="agri-card space-y-5 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-gray-600 dark:text-gray-300">{t('soil.soil_badge')}</span>
              <span className="rounded-full bg-[#14532d]/10 px-3 py-1 text-xs font-bold uppercase text-[#14532d] dark:bg-[#34D399]/20 dark:text-[#34D399]">
                {String(plan.soil_type || 'podzolic').replace(/_/g, ' ')} ({plan.soil_zone})
              </span>
            </div>

            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('soil.suitable_crops')}
              </h3>
              <div className="mt-2.5 space-y-2.5">
                {(plan.recommendations ?? []).map((rec) => (
                  <div key={rec.crop_id} className="agri-subcard p-3">
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span>{t(`crops.${rec.crop_id}`)}</span>
                      <span className="text-[#16a34a] dark:text-[#34D399]">{rec.suitability_pct}%</span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-[#23382A]">
                      <div
                        className="h-full rounded-full bg-[#16a34a] transition-all duration-500 dark:bg-[#34D399]"
                        style={{ width: `${Math.min(100, rec.suitability_pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {plan.cost_plan && (
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  {t('soil.cost_title')}
                </h3>
                <div className="agri-subcard mt-2.5 divide-y divide-[#DCE6DC] px-4 text-sm dark:divide-[#23382A]">
                  <div className="flex justify-between py-2.5">
                    <span className="text-gray-600 dark:text-gray-300">{t('soil.seed')}</span>
                    <span className="font-semibold">Rs. {plan.cost_plan.seed_rs?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-gray-600 dark:text-gray-300">{t('soil.fertilizer')}</span>
                    <span className="font-semibold">Rs. {plan.cost_plan.fertilizer_rs?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-gray-600 dark:text-gray-300">{t('soil.labour')}</span>
                    <span className="font-semibold">Rs. {plan.cost_plan.labour_rs?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-2.5">
                    <span className="text-gray-600 dark:text-gray-300">{t('soil.other')}</span>
                    <span className="font-semibold">Rs. {plan.cost_plan.other_rs?.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-3 text-base font-bold text-[#14532d] dark:text-[#34D399]">
                    <span>{t('soil.total')}</span>
                    <span>Rs. {plan.cost_plan.total_rs?.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </PortalShell>
  );
}
