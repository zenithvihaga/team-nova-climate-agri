import { describe, expect, it } from 'vitest';
import { buildGuideSections } from '../src/lib/cropGuideSections';
import { environmentalFactors, findDiseaseProfile } from '../src/lib/diseaseProfiles';

describe('crop guide sections', () => {
  it('splits a verified dataset guide into titled beginner sections without losing text', () => {
    const guide =
      'Paddy: Growing season: Maha, Yala. Suitable soils: alluvial, clay loam. Water need: high. Harvest in about 120 days. ' +
      'Flood sensitivity: medium. Common diseases: Paddy Blast. Before using any chemical, consult your local Agriculture Instructor.';
    const layout = buildGuideSections(guide, ['DOA crop recommendation 2024']);
    expect(layout.title).toBe('Paddy');
    const byKey = Object.fromEntries(layout.sections.map((s) => [s.key, s.items]));
    expect(byKey.seasons).toEqual(['Growing season: Maha, Yala.', 'Harvest in about 120 days.']);
    expect(byKey.soil_climate).toEqual(['Suitable soils: alluvial, clay loam.']);
    expect(byKey.water_care).toEqual(['Water need: high.']);
    expect(byKey.climate_disease).toHaveLength(3);
    expect(byKey.sources).toEqual(['DOA crop recommendation 2024']);
    const total = layout.sections.filter((s) => s.key !== 'sources').reduce((n, s) => n + s.items.length, 0);
    expect(total).toBe(7);
  });

  it('keeps an introductory sentence under Overview and does not read "drained" as rain', () => {
    const layout = buildGuideSections('Banana is a perennial fruit crop. It needs deep, well-drained soil.');
    const byKey = Object.fromEntries(layout.sections.map((s) => [s.key, s.items]));
    expect(layout.title).toBeNull();
    expect(byKey.overview).toEqual(['Banana is a perennial fruit crop.']);
    expect(byKey.soil_climate).toEqual(['It needs deep, well-drained soil.']);
    expect(byKey.climate_disease).toBeUndefined();
  });
});

describe('disease profiles', () => {
  it('finds a profile by backend disease_id or by name within the crop', () => {
    expect(findDiseaseProfile('paddy_blast')?.crop_id).toBe('paddy');
    expect(findDiseaseProfile(null, 'Possible paddy blast (sample photograph)', 'paddy')?.disease_id).toBe('paddy_blast');
    expect(findDiseaseProfile('unknown', 'No diagnosis available', 'paddy')).toBeNull();
  });

  it('compares the current weather deterministically', () => {
    const blast = findDiseaseProfile('paddy_blast')!;
    const wet = environmentalFactors(blast, { temp_c: 26, humidity_pct: 94, rain_mm_hr: 2 }, 'en');
    expect(wet.map((f) => f.status)).toEqual(['favourable', 'favourable', 'favourable']);
    const dry = environmentalFactors(blast, { temp_c: 33, humidity_pct: 60, rain_mm_hr: 0 }, 'si');
    expect(dry.map((f) => f.status)).toEqual(['less_favourable', 'less_favourable', 'less_favourable']);
    expect(environmentalFactors(blast, null, 'en').every((f) => f.status === 'no_data')).toBe(true);
  });
});
