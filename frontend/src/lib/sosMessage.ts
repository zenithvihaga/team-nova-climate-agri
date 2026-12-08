import { getCropById } from '../demo/data/crops';
import type { LangCode } from '../i18n/translations';

/** Damage category labels, written for the farmer's own SOS text in each language. */
const DAMAGE_LABEL: Record<string, Record<LangCode, string>> = {
  flood_inundation: { en: 'flood inundation', si: 'ගංවතුරෙන් යටවීම', ta: 'வெள்ள நீர் தேக்கம்' },
  wind_lodging: { en: 'wind lodging', si: 'සුළඟින් බෝග ඇද වැටීම', ta: 'காற்றால் பயிர் சாய்தல்' },
  disease_outbreak: { en: 'disease outbreak', si: 'රෝග පැතිරීම', ta: 'நோய் பரவல்' },
  drought_stress: { en: 'drought stress', si: 'නියඟ හානිය', ta: 'வறட்சி பாதிப்பு' },
  landslide_erosion: { en: 'slope erosion', si: 'බෑවුම් ඛාදනය', ta: 'சரிவு மண் அரிப்பு' },
};

const SEVERITY_LABEL: Record<string, Record<LangCode, string>> = {
  critical: { en: 'Critical', si: 'ඉතා බරපතළ', ta: 'மிகக் கடுமையான' },
  high: { en: 'High', si: 'ඉහළ', ta: 'அதிக' },
  moderate: { en: 'Moderate', si: 'මධ්‍යම', ta: 'மிதமான' },
  low: { en: 'Low', si: 'අඩු', ta: 'குறைந்த' },
};

const ACRES_PER_HECTARE = 2.471;

/** A plot's size in acres, which is the unit the damage report sends. */
export function plotAcres(plot: { area_value: number; area_unit: 'acres' | 'hectares' }): number {
  const acres = plot.area_unit === 'hectares' ? plot.area_value * ACRES_PER_HECTARE : plot.area_value;
  return Math.round(acres * 100) / 100;
}

export function localCropLabel(cropId: string, lang: LangCode): string {
  const crop = getCropById(cropId);
  if (!crop) return cropId.replace(/_/g, ' ');
  if (lang === 'si') return crop.sinhala_name;
  if (lang === 'ta') return crop.tamil_name;
  return crop.name;
}

export interface SosMessageInput {
  plotName: string;
  cropId: string;
  acres: string;
  category: string;
  severity: string;
  lang: LangCode;
}

/** Builds a short, deterministic SOS description so a farmer can report without typing. */
export function buildSosMessage({ plotName, cropId, acres, category, severity, lang }: SosMessageInput): string {
  const damage = DAMAGE_LABEL[category]?.[lang] ?? category.replace(/_/g, ' ');
  const level = SEVERITY_LABEL[severity]?.[lang] ?? severity;
  const crop = localCropLabel(cropId, lang);
  const hasAcres = acres.trim() !== '' && Number(acres) > 0;

  if (lang === 'si') {
    return [
      `SOS: ${plotName} බිම් කොටසේ ${damage} (බරපතළකම: ${level}).`,
      hasAcres ? `බෝගය: ${crop}, අක්කර ${acres} ක් පමණ හානියට පත්ව ඇත.` : `බෝගය: ${crop}.`,
      'කරුණාකර හදිසි නිලධාරී සහාය ලබා දෙන්න.',
    ].join(' ');
  }
  if (lang === 'ta') {
    return [
      `SOS: ${plotName} நிலத்தில் ${damage} (தீவிரம்: ${level}).`,
      hasAcres ? `பயிர்: ${crop}, சுமார் ${acres} ஏக்கர் பாதிக்கப்பட்டுள்ளது.` : `பயிர்: ${crop}.`,
      'தயவுசெய்து அவசர அதிகாரி உதவி வழங்கவும்.',
    ].join(' ');
  }
  return [
    `SOS: ${damage} at ${plotName} (severity: ${level}).`,
    hasAcres ? `Crop: ${crop}, about ${acres} acres affected.` : `Crop: ${crop}.`,
    'Please send urgent officer support.',
  ].join(' ');
}
