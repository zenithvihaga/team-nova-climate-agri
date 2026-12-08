/** @jsxImportSource ../../i18n/auto */
import React, { useMemo, useState } from 'react';
import { ExternalLink, Globe, Search } from 'lucide-react';
import { EmptyStateCard } from '../EmptyStateCard';
import { FocusDepthGroup, LiquidGlassCard } from '../LiquidGlassCard';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import { CropCatalogItem } from '../../types/app';

interface SearchGroundedResult {
  source_mode: string;
  model: string;
  summary: string;
  citations: Array<{ title: string; uri: string }>;
  /** Citations that are not web links (the team dataset reference). */
  source_notes?: string[];
}

export const CropExplorerView: React.FC<{
  crops: CropCatalogItem[];
  districtName?: string;
}> = ({ crops, districtName }) => {
  const { lang } = useLanguage();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [selectedCrop, setSelectedCrop] = useState<CropCatalogItem | null>(crops[0] || null);
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<SearchGroundedResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return crops.filter((c) => {
      const matchCat = category === 'all' || c.category === category;
      const q = search.trim().toLowerCase();
      const matchQ =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.sinhala_name.toLowerCase().includes(q) ||
        c.tamil_name.toLowerCase().includes(q) ||
        c.scientific_name.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [crops, category, search]);

  const handleUniversalSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiRequest<
        SearchGroundedResult & {
          crop_name?: string;
          guide?: string;
          climate_tip?: string;
          sources?: Array<{ title: string; url: string }>;
        }
      >('/api/crop-explorer', {
        method: 'POST',
        body: JSON.stringify({
          crop_name: aiQuery.trim(),
          lang,
        }),
      });
      if (res.summary) {
        setAiResult(res);
      } else {
        setAiResult({
          source_mode: res.source_mode || 'SIMULATED_DEMO',
          model: res.model || 'crop-explorer',
          summary: [res.guide, res.climate_tip].filter(Boolean).join('\n\n'),
          citations: Array.isArray(res.sources)
            ? res.sources.map((s) => ({ title: s.title, uri: s.url }))
            : [],
        });
      }
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold">Universal AI Crop Explorer</h2>
        <p className="mt-1 text-sm text-[#F4F2E8]/75">
          {IS_LIVE_API
            ? 'Browse the pilot crop specifications, or ask for a guide on any crop. Signed-in farmers get the server guide; visitors see a simulated one.'
            : 'Browse the pilot crop specifications, or try a simulated guide for banana, cinnamon or maize. Google Search grounding is not connected in this demonstration.'}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1">
          <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-white/50" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter verified crops (Paddy, Chilli, Tomato, Carrot...)"
            className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 pl-10 pr-4 text-sm text-white"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/12 bg-black/30 p-1">
          {[
            { id: 'all', label: 'All' },
            { id: 'grain', label: 'Grain' },
            { id: 'spice', label: 'Spice' },
            { id: 'fruit_vegetable', label: 'Vegetable' },
            { id: 'root_tuber', label: 'Root & Tuber' },
            { id: 'legume', label: 'Legume' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`min-h-12 rounded-lg px-3 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                category === cat.id ? 'bg-[#168B61] text-white' : 'text-[#F4F2E8]/75'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Verified Crop Cards + Selected Detail */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {filtered.length === 0 ? (
            <EmptyStateCard
              variant="no_records"
              title="No matching catalog crops"
              description="Try another crop name or use the Universal AI Search below to look up any additional crop."
              actionLabel="Reset Catalog Filters"
              onAction={() => {
                setSearch('');
                setCategory('all');
              }}
            />
          ) : (
            <FocusDepthGroup className="grid gap-4 sm:grid-cols-2">
              {filtered.map((crop) => (
                <LiquidGlassCard
                  key={crop.id}
                  elevationSize="large"
                  selected={selectedCrop?.id === crop.id}
                  onClick={() => setSelectedCrop(crop)}
                  className="p-4"
                >
                  <CropBotanicalAsset
                    cropId={crop.id}
                    size="lg"
                    className="h-32"
                    label={`${crop.name} botanical illustration`}
                  />
                  <div className="mt-3">
                    <p className="text-xs text-[#D8B45A]">
                      {crop.is_core_pilot ? 'Verified Pilot Crop' : 'Extended Catalog'} ·{' '}
                      {crop.duration_days_min}–{crop.duration_days_max} days
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold">{crop.name}</h3>
                    <p className="text-xs text-[#F4F2E8]/70">
                      {crop.sinhala_name} · {crop.tamil_name}
                    </p>
                  </div>
                </LiquidGlassCard>
              ))}
            </FocusDepthGroup>
          )}
        </div>

        <LiquidGlassCard className="p-6 lg:col-span-5" emphasis="elevated">
          {selectedCrop ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs text-[#83B85C]">Verified Catalog Specification</p>
                <h3 className="mt-1 font-display text-2xl font-bold">{selectedCrop.name}</h3>
                <p className="text-xs italic text-[#F4F2E8]/65">{selectedCrop.scientific_name}</p>
              </div>

              <div className="grid grid-cols-2 gap-3 border-y border-white/12 py-3 text-xs">
                <div>
                  <span className="text-[#F4F2E8]/60">Seasons:</span>{' '}
                  <strong>{selectedCrop.seasons.join(', ')}</strong>
                </div>
                <div>
                  <span className="text-[#F4F2E8]/60">Water:</span>{' '}
                  <strong className="capitalize">{selectedCrop.water_requirement}</strong>
                </div>
                <div>
                  <span className="text-[#F4F2E8]/60">Optimal Temp:</span>{' '}
                  <strong className="font-mono-tabular">
                    {selectedCrop.optimal_temp_c[0]}–{selectedCrop.optimal_temp_c[1]}°C
                  </strong>
                </div>
                <div>
                  <span className="text-[#F4F2E8]/60">Est. Cost/Acre:</span>{' '}
                  <strong className="font-mono-tabular">
                    LKR {selectedCrop.estimated_cost_per_acre_lkr.toLocaleString()}
                  </strong>
                </div>
              </div>

              <div className="text-sm space-y-2">
                <p>
                  <strong>Soil:</strong> {selectedCrop.soil_preference}
                </p>
                <p>
                  <strong>Common Diseases:</strong> {selectedCrop.common_diseases.join(', ')}
                </p>
                <p className="text-[#F4F2E8]/85">{selectedCrop.cultivation_notes}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[#F4F2E8]/65">Select a crop card to view specifications.</p>
          )}
        </LiquidGlassCard>
      </div>

      {/* Universal AI Search Grounding Section */}
      <LiquidGlassCard className="p-6">
        <div className="flex items-center gap-2 text-xs text-[#75B9D4]">
          <Globe className="h-4 w-4" />
          <span>Universal AI Crop Lookup · Google Search Grounded (Distinct from Verified Pilot Catalog)</span>
        </div>
        <h3 className="mt-1 font-display text-xl font-bold">
          Research Any Other Crop (e.g., Finger Millet, Cabbage, Cinnamon, Maize)
        </h3>

        <form onSubmit={handleUniversalSearch} className="mt-4 flex flex-wrap gap-3">
          <input
            type="text"
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder="Enter crop name to query Google Search grounded agricultural knowledge..."
            className="min-h-12 flex-1 rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
          />
          <button
            type="submit"
            disabled={aiLoading}
            className="min-h-12 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white hover:bg-[#199e6f]"
          >
            {aiLoading ? 'Searching...' : IS_LIVE_API ? 'Explore crop' : 'Explore (simulated)'}
          </button>
        </form>

        {aiError && (
          <div className="mt-4 rounded-xl border border-rose-400/40 bg-rose-950/60 p-4 text-sm text-rose-100">
            {aiError}
          </div>
        )}

        {aiResult && (
          <div className="mt-5 space-y-4 rounded-xl border border-white/12 bg-black/25 p-5">
            <p className="text-xs text-[#D8B45A]">
              {aiResult.source_mode === 'SIMULATED_DEMO' ? 'SIMULATED guide' : `${aiResult.source_mode.replace(/_/g, ' ')} guide`} ({aiResult.model}) — confirm local suitability with your Agriculture Instructor.
            </p>
            <div className="whitespace-pre-line text-sm leading-relaxed text-[#F4F2E8]/90">
              {aiResult.summary}
            </div>
            {aiResult.source_notes?.map((note, idx) => (
              <p key={idx} className="text-xs text-[#75B9D4]">Source: {note}</p>
            ))}
            {aiResult.citations.length > 0 && (
              <div className="border-t border-white/10 pt-3">
                <p className="text-xs font-semibold text-[#75B9D4]">Grounded Source Citations:</p>
                <ul className="mt-2 space-y-1.5">
                  {aiResult.citations.map((c, idx) => (
                    <li key={idx}>
                      <a
                        href={c.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-[#83B85C] underline-offset-4 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>{c.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </LiquidGlassCard>
    </div>
  );
};
