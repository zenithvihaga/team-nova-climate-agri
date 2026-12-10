import { describe, expect, it } from 'vitest';
import { buildSosMessage, plotAcres } from '../src/lib/sosMessage';

const base = { plotName: 'North Field', cropId: 'paddy', acres: '1.5', category: 'flood_inundation', severity: 'high' };

describe('auto SOS message', () => {
  it('summarises plot, crop, acres, damage and severity in English', () => {
    const text = buildSosMessage({ ...base, lang: 'en' });
    expect(text).toContain('North Field');
    expect(text).toContain('flood inundation');
    expect(text).toContain('High');
    expect(text).toContain('1.5 acres');
    expect(text.startsWith('SOS:')).toBe(true);
  });

  it('writes Sinhala and Tamil text in their own scripts', () => {
    const si = buildSosMessage({ ...base, lang: 'si' });
    const ta = buildSosMessage({ ...base, lang: 'ta' });
    expect(si).toMatch(/[඀-෿]/);
    expect(si).toContain('අක්කර 1.5');
    expect(si).toContain('ගංවතුරෙන් යටවීම');
    expect(ta).toMatch(/[஀-௿]/);
    expect(ta).toContain('1.5 ஏக்கர்');
    expect(si).not.toMatch(/flood|acres|severity/i);
    expect(ta).not.toMatch(/flood|acres|severity/i);
  });

  it('omits the acres clause when acres are unknown', () => {
    expect(buildSosMessage({ ...base, acres: '', lang: 'en' })).not.toContain('acres');
  });

  it('converts hectare plots to acres for the report', () => {
    expect(plotAcres({ area_value: 2, area_unit: 'hectares' })).toBe(4.94);
    expect(plotAcres({ area_value: 1.25, area_unit: 'acres' })).toBe(1.25);
  });
});
