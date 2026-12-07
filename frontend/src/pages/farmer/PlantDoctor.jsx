import { useState } from 'react';
import { api, errorKey } from '../../api/client.js';
import PortalShell from '../../components/PortalShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../i18n/index.js';
import { compressImage } from '../../utils/image.js';

const CORE_CROPS = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'];

function createSampleLeafBlob(cropId) {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 260;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#14532d';
    ctx.fillRect(0, 0, 400, 260);
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.ellipse(200, 130, 130, 52, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(175, 125, 14, 0, Math.PI * 2);
    ctx.arc(225, 140, 10, 0, Math.PI * 2);
    ctx.fill();
    canvas.toBlob(
      (blob) => {
        const file = new File([blob], `sample-${cropId}.jpg`, { type: 'image/jpeg' });
        resolve({
          file,
          previewUrl: URL.createObjectURL(blob),
          width: 400,
          height: 260,
          sizeBytes: blob.size,
        });
      },
      'image/jpeg',
      0.85,
    );
  });
}

export default function PlantDoctor() {
  const { lang } = useAuth();
  const t = useT();

  const [crop, setCrop] = useState('paddy');
  const [photo, setPhoto] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [showTimeline, setShowTimeline] = useState(false);
  const [errKey, setErrKey] = useState(null);

  async function onFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setPhoto(compressed);
      setResult(null);
      setErrKey(null);
    } catch {
      setErrKey('errors.BAD_REQUEST');
    }
  }

  async function selectSamplePreset(sampleCrop) {
    setCrop(sampleCrop);
    setResult(null);
    setErrKey(null);
    const sample = await createSampleLeafBlob(sampleCrop);
    setPhoto(sample);
  }

  async function handleAnalyze(e) {
    e.preventDefault();
    if (!photo?.file || loading) return;
    setLoading(true);
    setErrKey(null);
    try {
      const data = await api('/api/plant-doctor', {
        method: 'POST',
        form: { image: photo.file, crop, lang },
      });
      setResult(data);
    } catch (err) {
      setErrKey(errorKey(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PortalShell titleKey="doctor.title">
      <div className="space-y-5">
        <section className="agri-card p-4 sm:p-5">
          <h2 className="text-lg font-bold">{t('doctor.title')}</h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 break-words">{t('doctor.subtitle')}</p>

          <form onSubmit={handleAnalyze} className="mt-4 space-y-4">
            <div>
              <p className="mb-2 text-sm font-semibold">{t('doctor.crop_label')}</p>
              <div className="flex flex-wrap gap-2">
                {CORE_CROPS.map((c) => {
                  const active = crop === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCrop(c)}
                      className={`min-h-12 rounded-xl border px-4 py-2 text-sm font-semibold transition-all ${
                        active
                          ? 'border-[#14532d] bg-[#14532d] text-white dark:border-[#34D399] dark:bg-[#34D399] dark:text-[#0B140E]'
                          : 'border-[#DCE6DC] bg-[#F6F9F6] text-[#0F1F14] dark:border-[#23382A] dark:bg-[#0B140E] dark:text-[#ECFDF5]'
                      }`}
                    >
                      {t(`crops.${c}`)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Instant Demo Sample Leaf Presets */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('doctor.sample_presets')}
              </p>
              <div className="flex flex-wrap gap-2">
                {['paddy', 'chilli', 'tomato'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => selectSamplePreset(preset)}
                    className="agri-pill text-xs"
                  >
                    🌿 {t(`crops.${preset}`)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="doctor-photo" className="mb-1.5 block text-sm font-semibold">
                {t('doctor.photo_label')}
              </label>
              <input
                id="doctor-photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={onFileChange}
                className="agri-input py-2.5 file:mr-3 file:rounded-lg file:border-0 file:bg-[#14532d] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white dark:file:bg-[#34D399] dark:file:text-[#0B140E]"
              />
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('doctor.upload_hint')}</p>
            </div>

            {photo?.previewUrl && (
              <div className="agri-subcard overflow-hidden p-2">
                <img src={photo.previewUrl} alt="" className="max-h-56 w-full rounded-lg object-contain" />
                <p className="mt-1 text-center text-xs text-gray-500 dark:text-gray-400">
                  {photo.width}×{photo.height}px · {Math.round(photo.sizeBytes / 1024)} KB
                </p>
              </div>
            )}

            {errKey && (
              <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
                {t(errKey)}
              </p>
            )}

            <button type="submit" disabled={loading || !photo} className="agri-btn-primary">
              {loading && (
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              {loading ? t('doctor.analyzing') : t('doctor.analyze_btn')}
            </button>
          </form>
        </section>

        {result && (
          <section className="agri-card space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold break-words">{result.name}</h3>
              <span className="rounded-full bg-[#14532d]/10 px-3 py-1 text-xs font-bold text-[#14532d] dark:bg-[#34D399]/20 dark:text-[#34D399]">
                {t('doctor.confidence', { pct: Math.round((result.confidence ?? 0) * 100) })}
              </span>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                result.spray_now === false
                  ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/50 dark:bg-red-950/50 dark:text-red-100'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/45 dark:bg-emerald-950/45 dark:text-emerald-100'
              }`}
            >
              <p className="text-xs font-bold uppercase tracking-wider">{t('doctor.rain_guard_title')}</p>
              <p className="mt-1 text-sm font-bold break-words">
                {result.spray_now === false ? t('doctor.spray_unsafe') : t('doctor.spray_safe')}
              </p>
              {result.rain_warning && <p className="mt-1 text-xs opacity-90 break-words">{result.rain_warning}</p>}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                {t('doctor.steps_title')}
              </p>
              <ul className="mt-2 space-y-2">
                {(result.treatment_steps ?? []).map((step, i) => (
                  <li key={i} className="agri-subcard px-3.5 py-2.5 text-sm">
                    {i + 1}. {step}
                  </li>
                ))}
              </ul>
            </div>

            {/* Collapsible 48h Safe Spray Window Timeline */}
            {Array.isArray(result.spray_windows_48h) && (
              <div className="border-t border-[#DCE6DC] pt-3 dark:border-[#23382A]">
                <button
                  type="button"
                  onClick={() => setShowTimeline((v) => !v)}
                  className="agri-btn-secondary"
                >
                  {showTimeline ? '▲' : '▼'} {t('doctor.spray_window_title')}
                </button>
                {showTimeline && (
                  <div className="mt-3 space-y-2">
                    {result.spray_windows_48h.map((w, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                          w.safe
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200'
                            : 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-200'
                        }`}
                      >
                        <span>{w.window}</span>
                        <span>
                          {w.safe ? t('doctor.safe_window') : t('doctor.rain_blocked')} ({w.rain_prob}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </PortalShell>
  );
}
