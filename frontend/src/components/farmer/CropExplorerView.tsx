/** @jsxImportSource ../../i18n/auto */
import React, { useMemo, useState } from 'react';
import { BookOpen, CalendarDays, CloudSun, Droplets, ExternalLink, Globe, Mountain, Search } from 'lucide-react';
import { EmptyStateCard } from '../EmptyStateCard';
import { FocusDepthGroup, LiquidGlassCard } from '../LiquidGlassCard';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import { buildGuideSections, GUIDE_SECTION_TITLE, GuideSectionKey } from '../../lib/cropGuideSections';
import { CropCatalogItem } from '../../types/app';
import { CostBreakdown } from './CostBreakdown';

interface SearchGroundedResult {
  source_mode: string;
  model: string;
  summary: string;
  citations: Array<{ title: string; uri: string }>;
  /** Citations that are not web links (the team dataset reference). */
  source_notes?: string[];
}

type GuideItem =
  | string
  | { label: string; value: string }
  | { breakdown: CropCatalogItem['cost_breakdown_per_acre_lkr'] };

const SECTION_ICON: Record<GuideSectionKey, React.ComponentType<{ className?: string }>> = {
  overview: BookOpen,
  soil_climate: Mountain,
  seasons: CalendarDays,
  water_care: Droplets,
  climate_disease: CloudSun,
  sources: ExternalLink,
};

const SECTION_COLOUR: Record<GuideSectionKey, string> = {
  overview: 'text-[#83B85C]',
  soil_climate: 'text-[#D8B45A]',
  seasons: 'text-[#75B9D4]',
  water_care: 'text-[#75B9D4]',
  climate_disease: 'text-amber-200',
  sources: 'text-[#F4F2E8]/75',
};

/** Numbered, scannable guide sections with headings and bullet points. */
const GuideSections: React.FC<{
  sections: Array<{ key: GuideSectionKey; items: GuideItem[] }>;
  links?: Array<{ title: string; uri: string }>;
}> = ({ sections, links = [] }) => {
  const shown = sections.filter((s) => s.items.length > 0 || (s.key === 'sources' && links.length > 0));
  if (!shown.some((s) => s.key === 'sources') && links.length > 0) shown.push({ key: 'sources', items: [] });
  return (
    <div className="space-y-3">
      {shown.map((section) => {
        const Icon = SECTION_ICON[section.key];
        return (
          <section key={section.key} className="rounded-xl border border-white/10 bg-black/20 p-4">
            <h4 className={`flex items-center gap-2 text-sm font-semibold ${SECTION_COLOUR[section.key]}`}>
              <Icon className="h-4 w-4 shrink-0" />
              <span>{GUIDE_SECTION_TITLE[section.key]}</span>
            </h4>
            {section.items.length > 0 && (
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#F4F2E8]/90">
                {section.items.map((item, idx) =>
                  typeof item !== 'string' && 'breakdown' in item ? (
                    <li key={idx} className="list-none -ml-5">
                      <CostBreakdown breakdown={item.breakdown} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2" />
                    </li>
                  ) : typeof item === 'string' ? (
                    <li key={idx}>{item}</li>
                  ) : (
                    <li key={idx}>
                      <strong className="font-semibold">{item.label}</strong>
                      <span>: </span>
                      <span>{item.value}</span>
                    </li>
                  )
                )}
              </ul>
            )}
            {section.key === 'sources' && links.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {links.map((c, idx) => (
                  <li key={idx}>
                    <a
                      href={c.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 text-xs text-[#83B85C] underline-offset-4 hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{c.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
};

/** Verified catalog fields mapped onto the same six beginner sections. */
function catalogSections(crop: CropCatalogItem): Array<{ key: GuideSectionKey; items: GuideItem[] }> {
  const notes = crop.cultivation_notes
    .split(/(?<=[.!?])\s+/)
    .map((n) => n.trim())
    .filter(Boolean);
  return [
    {
      key: 'overview',
      items: [
        { label: 'Local names', value: `${crop.sinhala_name} · ${crop.tamil_name}` },
        { label: 'Scientific name', value: crop.scientific_name },
        { label: 'Expected yield', value: `${crop.expected_yield_kg_per_acre[0].toLocaleString()}–${crop.expected_yield_kg_per_acre[1].toLocaleString()} kg/acre` },
      ],
    },
    {
      key: 'soil_climate',
      items: [
        { label: 'Soil', value: crop.soil_preference },
        { label: 'Optimal Temp', value: `${crop.optimal_temp_c[0]}–${crop.optimal_temp_c[1]}°C` },
      ],
    },
    {
      key: 'seasons',
      items: [
        { label: 'Seasons', value: crop.seasons.join(', ') },
        { label: 'Duration', value: `${crop.duration_days_min}–${crop.duration_days_max} days` },
        ...(crop.growth_stages.length > 0 ? [{ label: 'Growth stages', value: crop.growth_stages.join(' → ') }] : []),
      ],
    },
    {
      key: 'water_care',
      items: [
        { label: 'Water', value: crop.water_requirement.charAt(0).toUpperCase() + crop.water_requirement.slice(1) },
        { label: 'Est. Cost/Acre', value: `LKR ${crop.estimated_cost_per_acre_lkr.toLocaleString()}` },
        { breakdown: crop.cost_breakdown_per_acre_lkr },
        ...notes,
      ],
    },
    {
      key: 'climate_disease',
      items: [
        { label: 'Common Diseases', value: crop.common_diseases.join(', ') },
        'Check the weather forecast before spraying: rain washes sprays off and spreads many leaf diseases.',
      ],
    },
    { key: 'sources', items: ['Team Nova verified pilot crop catalog'] },
  ];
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

  const guideLayout = useMemo(
    () => (aiResult ? buildGuideSections(aiResult.summary, aiResult.source_notes ?? []) : null),
    [aiResult]
  );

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

              <GuideSections sections={catalogSections(selectedCrop)} />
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
            {guideLayout?.title && (
              <h4 className="font-display text-lg font-semibold">{guideLayout.title}</h4>
            )}
            <GuideSections sections={guideLayout?.sections ?? []} links={aiResult.citations} />
          </div>
        )}
      </LiquidGlassCard>
    </div>
  );
};
