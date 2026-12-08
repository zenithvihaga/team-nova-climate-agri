import { afterEach, describe, expect, it } from 'vitest';
import { FARMER_STRINGS } from '../src/i18n/auto/farmer';
import { OFFICER_STRINGS } from '../src/i18n/auto/officer';
import { setUiLanguage, tr } from '../src/i18n/auto/translate';

const ALL = [...FARMER_STRINGS, ...OFFICER_STRINGS];
const SINHALA = /[඀-෿]/;
const TAMIL = /[஀-௿]/;
// Entries that are codes or units in every language.
const LANGUAGE_NEUTRAL = new Set(['SMS']);

describe('auto-translation tables', () => {
  afterEach(() => setUiLanguage('en'));

  it('has no duplicate English keys', () => {
    const seen = new Set<string>();
    const dups = ALL.map(([en]) => en.replace(/\s+/g, ' ').trim()).filter((k) => (seen.has(k) ? true : (seen.add(k), false)));
    expect(dups).toEqual([]);
  });

  it('gives every entry real Sinhala and Tamil script', () => {
    const bad = ALL.filter(([en, si, ta]) => !LANGUAGE_NEUTRAL.has(en) && !(SINHALA.test(si) && TAMIL.test(ta))).map(([en]) => en);
    expect(bad).toEqual([]);
  });

  it('translates form labels and dropdown options, and leaves English untouched', () => {
    setUiLanguage('si');
    expect(tr('Plot Name *')).toBe('වගා බිමේ නම *');
    expect(tr('Alternate Wetting & Drying (AWD)')).toContain('AWD');
    setUiLanguage('ta');
    expect(tr('Irrigation Method')).toBe('நீர்ப்பாசன முறை');
    setUiLanguage('en');
    expect(tr('Plot Name *')).toBe('Plot Name *');
  });
});
