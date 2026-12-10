/**
 * Splits a crop guide (verified dataset text or an AI explorer guide) into beginner-friendly
 * sections. Purely presentational: every sentence is kept verbatim and placed under exactly one
 * heading by keyword scoring, so nothing is invented, dropped or rewritten.
 */
export type GuideSectionKey = 'overview' | 'soil_climate' | 'seasons' | 'water_care' | 'climate_disease' | 'sources';

export interface GuideSection {
  key: GuideSectionKey;
  items: string[];
}

export const GUIDE_SECTION_ORDER: GuideSectionKey[] = [
  'overview',
  'soil_climate',
  'seasons',
  'water_care',
  'climate_disease',
  'sources',
];

/** English headings; Sinhala/Tamil come from the farmer translation table. */
export const GUIDE_SECTION_TITLE: Record<GuideSectionKey, string> = {
  overview: '1. Overview',
  soil_climate: '2. Soil & Climate',
  seasons: '3. Seasons & Duration',
  water_care: '4. Water & Care',
  climate_disease: '5. Climate & Disease Tip',
  sources: '6. Sources',
};

// Keyword stems in English, Sinhala and Tamil. Earlier entries win ties.
const KEYWORDS: Array<[Exclude<GuideSectionKey, 'overview' | 'sources'>, RegExp]> = [
  [
    'climate_disease',
    /disease|pest|blight|rot\b|fung|virus|bacteri|insect|flood|\brain|drought|monsoon|weather|chemical|pesticide|instructor|consult|රෝග|පළිබෝධ|ගංවතුර|වැසි|වර්ෂා|නියඟ|කාලගුණ|රසායන|උපදේශක|நோய்|பூச்சி|வெள்ள|மழை|வறட்சி|இரசாயன|போதனாசிரிய/gi,
  ],
  [
    'seasons',
    /season|maha|yala|harvest|duration|\bdays?\b|\bweeks?\b|\bmonths?\b|perennial|annual|කන්න|මහ\s|යල|අස්වැන්න|දින|සති|මාස|பருவ|மகா|யால|அறுவடை|நாட்கள|வாரங்கள|மாத/gi,
  ],
  [
    'water_care',
    /water|irrigat|moisture|fertili|manure|compost|prun|weed|spacing|mulch|stak|\bcare\b|ජල|වාරි|තෙතමන|පොහොර|කොම්පෝස්ට්|කප්පාදු|වල්|நீர்|பாசன|ஈரம்|உரம்|கத்தரி|களை/gi,
  ],
  [
    'soil_climate',
    /soil|loam|clay|\bsand|drain|\bph\b|climate|zone|temperat|°c|altitude|upcountry|low ?country|highland|lowland|\bsun\b|\bshade|පස(?!ු)|දේශගුණ|කලාප|උෂ්ණත්ව|කඳුකර|උඩරට|පහතරට|බැස|மண்|காலநிலை|வலய|வெப்பநிலை|மலைநாட்டு|தாழ்நில|வடிகால்/gi,
  ],
];

// Split after . ! ? or the Sinhala/Tamil danda, but keep "Rs. 500" and "e.g. maize" in one sentence.
const SENTENCE_SPLIT = /(?<!\b(?:Rs|No|approx|ca|e\.g|i\.e)\.)(?<=[.!?।])\s+|\n+/i;

function splitSentences(text: string): string[] {
  return text
    .split(SENTENCE_SPLIT)
    .map((s) => s.replace(/^[-•*\d.)\s]+(?=\S)/, '').trim())
    .filter((s) => s.length > 1);
}

function classify(sentence: string): GuideSectionKey {
  let best: GuideSectionKey = 'overview';
  let bestScore = 0;
  for (const [key, pattern] of KEYWORDS) {
    const score = sentence.match(pattern)?.length ?? 0;
    if (score > bestScore) {
      best = key;
      bestScore = score;
    }
  }
  return best;
}

export interface GuideLayout {
  /** Crop name when the guide opens with "<name>: …". */
  title: string | null;
  sections: GuideSection[];
}

/** Sections in display order, empty ones omitted. */
export function buildGuideSections(summary: string, sources: string[] = []): GuideLayout {
  let title: string | null = null;
  const buckets = new Map<GuideSectionKey, string[]>(GUIDE_SECTION_ORDER.map((k) => [k, []]));
  const sentences = splitSentences(summary || '');

  sentences.forEach((sentence, index) => {
    let text = sentence;
    if (index === 0) {
      // The verified guide opens with "<Crop name>: Growing season: …"; the name becomes the title.
      const lead = /^([^:]{1,60}):\s+(.+[:—].*)$/.exec(sentence);
      if (lead) {
        title = lead[1].trim();
        text = lead[2].trim();
      } else {
        // A free-text guide opens by describing the crop: that is the overview.
        buckets.get('overview')!.push(text);
        return;
      }
    }
    buckets.get(classify(text))!.push(text);
  });

  buckets.get('sources')!.push(...sources.filter((s) => s.trim()));
  return {
    title,
    sections: GUIDE_SECTION_ORDER.map((key) => ({ key, items: buckets.get(key)! })).filter((s) => s.items.length > 0),
  };
}
