import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CROP_CATALOG } from '../src/demo/data/crops';
import { BackendCropPlan, cropPlanView } from '../src/lib/liveAdapter';

const data = JSON.parse(readFileSync(new URL('../../data/crops.json', import.meta.url), 'utf8'));

const plan: BackendCropPlan = {
  soil_type: 'alluvial',
  top_crops: [
    { crop_id: 'chilli', suitability_pct: 40, est_cost_rs: 225000, within_budget: false, reason: 'REASON' },
    { crop_id: 'paddy', suitability_pct: 95, est_cost_rs: 110000, within_budget: true, reason: 'REASON' },
  ],
  cost_plan: { seed_rs: 18000, fertilizer_rs: 52000, labor_rs: 115000, other_rs: 40000, total_rs: 225000 },
  cost_plan_crop_id: 'chilli',
  cost_source: { note: data.meta.cost_note },
  is_fallback: false,
  ai_mode: 'cache',
  acres: 1,
};

describe('verified crop cost baseline', () => {
  it('matches data/crops.json cost_per_acre_rs.total for every pilot crop', () => {
    for (const crop of data.crops) {
      const ui = CROP_CATALOG.find((c) => c.id === crop.crop_id);
      expect(ui?.estimated_cost_per_acre_lkr, crop.crop_id).toBe(crop.cost_per_acre_rs.total);
    }
  });

  it('splits every catalog crop into four parts that sum to its per-acre total', () => {
    for (const crop of CROP_CATALOG) {
      const { seed, fertilizer, labour, other } = crop.cost_breakdown_per_acre_lkr;
      expect(seed + fertilizer + labour + other, crop.id).toBe(crop.estimated_cost_per_acre_lkr);
    }
  });

  it('copies the pilot crop split exactly from data/crops.json', () => {
    for (const crop of data.crops) {
      const { seed, fertilizer, labour, other } = crop.cost_per_acre_rs;
      expect(CROP_CATALOG.find((c) => c.id === crop.crop_id)?.cost_breakdown_per_acre_lkr, crop.crop_id).toEqual({ seed, fertilizer, labour, other });
    }
  });
});

describe('Soil Vision wording', () => {
  it('keeps English output and numbers', () => {
    const view = cropPlanView(plan, 'en');
    expect(view.visible_characteristics[0]).toBe('Soil type (AI visual estimate, not a lab test): alluvial soil');
    expect(view.suitable_crop_suggestions[0]).toBe('Chilli (Capsicum) 40% · Rs. 225,000 (over budget) — REASON'.replace('Chilli (Capsicum)', CROP_CATALOG.find((c) => c.id === 'chilli')!.name));
    expect(view.preparation_guidance.at(-1)).toContain('total: Rs. 225,000');
    expect(view.important_uncertainties).toBe(data.meta.cost_note);
  });

  it('translates every wrapper string to Sinhala and Tamil', () => {
    for (const lang of ['si', 'ta'] as const) {
      const view = cropPlanView(plan, lang);
      const all = [...view.visible_characteristics, ...view.suitable_crop_suggestions, ...view.preparation_guidance, view.important_uncertainties, view.soil_testing_recommendation].join('\n');
      for (const english of ['Soil type', 'alluvial', 'within budget', 'over budget', 'seed', 'fertilizer', 'labor', 'other', 'total', 'team assumptions', 'Rs.']) {
        expect(all, `${lang}: ${english}`).not.toContain(english);
      }
      expect(all).toContain('225,000');
      expect(all).toMatch(lang === 'si' ? /[඀-෿]/ : /[஀-௿]/);
    }
  });
});
