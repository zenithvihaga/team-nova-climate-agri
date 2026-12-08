/** @jsxImportSource ../../i18n/auto */
import React, { useState } from 'react';
import { AlertTriangle, Camera, Leaf, ScanLine, Upload, Volume2 } from 'lucide-react';
import { LiquidGlassCard } from '../LiquidGlassCard';
import { GlassDropdown } from '../ui/GlassDropdown';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import { CropCatalogItem } from '../../types/app';

interface PlantDoctorResult {
  source_mode: string;
  model: string;
  possible_condition: string;
  visible_symptoms: string[];
  alternative_possibilities: string[];
  uncertainty_note: string;
  recommended_next_steps: string[];
  rain_treatment_note: string;
  specialist_referral: string;
}

export const PlantDoctorView: React.FC<{
  crops: CropCatalogItem[];
  defaultCropId?: string;
  weatherSummary?: string;
}> = ({ crops, defaultCropId = 'paddy', weatherSummary }) => {
  const { lang, speakText } = useLanguage();
  const [selectedCrop, setSelectedCrop] = useState(defaultCropId);
  const [symptoms, setSymptoms] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<PlantDoctorResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [audioNote, setAudioNote] = useState<string | null>(null);

  const handleFileChange = (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Unsupported file type. Please choose a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.');
      return;
    }
    setError(null);
    setResult(null);
    setMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl.split(',')[1] || '');
    };
    reader.readAsDataURL(file);
  };

  const loadSampleLeaf = async () => {
    setError(null);
    setResult(null);
    // The bundled test photo has a recorded backend answer, so it works without AI credits.
    const samplePath = IS_LIVE_API ? '/samples/leaf_01.jpg' : '/src/assets/images/ai_plant_leaf_sample_1796669313225.jpg';
    try {
      const res = await fetch(samplePath);
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        setPreviewUrl(dataUrl);
        setMimeType(blob.type || 'image/jpeg');
        setImageBase64(dataUrl.split(',')[1] || '');
        setSelectedCrop('paddy');
        setSymptoms('Elliptical brown spots with gray centers observed on upper paddy leaves');
      };
      reader.readAsDataURL(blob);
    } catch {
      setError('Could not load sample paddy leaf image.');
    }
  };

  const submitAnalysis = async () => {
    if (!imageBase64) {
      setError('Please capture, upload, or load a sample plant image first.');
      return;
    }
    setScanning(true);
    setError(null);
    setAudioNote(null);
    try {
      const cropName = crops.find((c) => c.id === selectedCrop)?.name || selectedCrop;
      const data = await apiRequest<PlantDoctorResult>('/api/ai/plant-doctor', {
        method: 'POST',
        body: JSON.stringify({
          image_base64: imageBase64,
          mime_type: mimeType,
          crop_name: cropName,
          symptoms,
          weather_summary: weatherSummary,
          language: lang,
        }),
      });
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold">AI Plant Doctor</h2>
        <p className="mt-1 text-sm text-[#F4F2E8]/75">
          {IS_LIVE_API
            ? 'Your photo is sent to the Team Nova server. In cache mode only recorded sample photos have an answer; the rain guard is always applied.'
            : 'SIMULATED demonstration of the Google AI plant assessment. Only the bundled sample leaf has a curated answer; no Gemini request is made and no photo leaves this device.'}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <LiquidGlassCard className="p-6 lg:col-span-5">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs text-[#F4F2E8]/75">Select Crop</label>
              <GlassDropdown
                value={selectedCrop}
                onChange={setSelectedCrop}
                ariaLabel="Select Crop for AI Diagnosis"
                options={crops.map((c) => ({
                  value: c.id,
                  label: c.name,
                  sublabel: c.category,
                  icon: <CropBotanicalAsset cropId={c.id} size="xs" animated={false} />,
                }))}
              />
            </div>

            <div className="relative overflow-hidden rounded-xl border border-dashed border-white/25 bg-black/30 p-4 text-center">
              {previewUrl ? (
                <div className="relative">
                  <img
                    src={previewUrl}
                    alt="Uploaded crop leaf for inspection"
                    className="aspect-[4/3] w-full rounded-lg object-cover"
                  />
                  {scanning && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-lg bg-[#06141B]/65 backdrop-blur-xs">
                      <ScanLine className="h-8 w-8 animate-pulse text-[#83B85C]" />
                      <p className="mt-2 text-xs font-medium text-[#F4F2E8]">
                        {IS_LIVE_API ? 'Analysing photo…' : 'Preparing demonstration result…'}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-8">
                  <Leaf className="mx-auto h-10 w-10 text-[#83B85C]" />
                  <p className="mt-2 text-sm text-[#F4F2E8]/80">
                    Take a clear daylight photo of affected leaves or stems
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-semibold hover:bg-white/20">
                <Upload className="h-4 w-4" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                  className="hidden"
                />
              </label>

              <label className="inline-flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-semibold hover:bg-white/20">
                <Camera className="h-4 w-4" />
                <span>Camera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                  className="hidden"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={loadSampleLeaf}
              className="min-h-11 w-full rounded-xl border border-[#D8B45A]/40 bg-[#D8B45A]/15 px-4 text-xs font-medium text-[#F4F2E8] hover:bg-[#D8B45A]/25"
            >
              Load Sample Rice Leaf Blast Photo (Demo Sample)
            </button>

            {!IS_LIVE_API && (
            <div>
              <label className="block text-xs text-[#F4F2E8]/75">
                Optional Observed Symptoms
              </label>
              <textarea
                rows={3}
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                placeholder="Describe yellowing, spots, wilting, or recent rainfall..."
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-black/35 p-3 text-sm text-white"
              />
            </div>
            )}

            <button
              type="button"
              disabled={scanning}
              onClick={submitAnalysis}
              className="min-h-12 w-full rounded-xl bg-[#168B61] py-3 text-sm font-semibold text-white transition hover:bg-[#199e6f] disabled:opacity-50"
            >
              {scanning ? 'Preparing…' : IS_LIVE_API ? 'Analyse photo' : 'Run simulated assessment'}
            </button>
          </div>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-6 lg:col-span-7">
          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/60 p-4 text-sm text-rose-100">
              <p className="font-semibold">AI Analysis Unavailable</p>
              <p className="mt-1">{error}</p>
            </div>
          )}

          {!result && !error && (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center text-[#F4F2E8]/65">
              <ScanLine className="h-10 w-10 text-[#168B61]" />
              <p className="mt-3 max-w-md text-sm">
                {IS_LIVE_API
                  ? 'Upload a leaf photo or load the sample. This is advice only, not a confirmed diagnosis.'
                  : 'Load the demonstration sample on the left. Other photographs honestly return “no diagnosis available”. No certainty scores or pesticide doses are given.'}
              </p>
            </div>
          )}

          {result && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-4">
                <div>
                  <p className="text-xs text-[#83B85C]">
                    {result.source_mode === 'SIMULATED_DEMO' ? 'SIMULATED' : result.source_mode.replace(/_/g, ' ')} · {result.model} · Not a diagnosis
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-bold">
                    {result.possible_condition}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const msg = `${result.possible_condition}. ${result.recommended_next_steps.join(' ')}`;
                    const res = speakText(msg);
                    setAudioNote(res.message);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-medium hover:bg-white/20"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>Listen</span>
                </button>
              </div>

              {audioNote && <p className="text-xs text-[#75B9D4]">{audioNote}</p>}

              {result.visible_symptoms.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-[#D8B45A]">Visible Symptoms</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-[#F4F2E8]/85">
                    {result.visible_symptoms.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-[#75B9D4]">Alternative Possibilities</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-[#F4F2E8]/85">
                    {result.alternative_possibilities.map((a, idx) => (
                      <li key={idx}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-[#83B85C]">Recommended Next Steps</h4>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-[#F4F2E8]/90">
                  {result.recommended_next_steps.map((n, idx) => (
                    <li key={idx}>{n}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-[#75B9D4]/30 bg-[#75B9D4]/10 p-4 text-sm">
                <p className="font-semibold text-[#75B9D4]">Rain-Aware Treatment Consideration</p>
                <p className="mt-1 text-[#F4F2E8]/85">{result.rain_treatment_note}</p>
              </div>

              <div className="rounded-xl border border-amber-400/30 bg-amber-950/35 p-4 text-xs text-amber-100">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-300" />
                  <span>Uncertainty & Specialist Guidance</span>
                </div>
                <p className="mt-1">{result.uncertainty_note}</p>
                <p className="mt-1.5 font-medium">{result.specialist_referral}</p>
              </div>
            </div>
          )}
        </LiquidGlassCard>
      </div>
    </div>
  );
};
