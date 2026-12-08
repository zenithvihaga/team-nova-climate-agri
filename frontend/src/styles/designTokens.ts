import { CropTheme } from '../context/EnvironmentContext';

export const NOVA_SPRINGS = {
  gentle: { type: 'spring' as const, stiffness: 260, damping: 28, mass: 0.9 },
  crisp: { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.75 },
  snappy: { type: 'spring' as const, stiffness: 460, damping: 36, mass: 0.65 },
  popover: { type: 'spring' as const, stiffness: 360, damping: 30, mass: 0.8 },
};

export const NOVA_DURATIONS = {
  fast: 0.16,
  medium: 0.26,
  page: 0.32,
  atmosphere: 0.9,
};

export interface CropPaletteToken {
  id: CropTheme | 'extended';
  label: string;
  sinhala: string;
  tamil: string;
  primary: string;
  secondary: string;
  highlight: string;
  accentGlow: string;
  soil: string;
}

export const CROP_PALETTES: Record<CropTheme | 'extended', CropPaletteToken> = {
  neutral: {
    id: 'neutral',
    label: 'Unregistered Plot',
    sinhala: 'වගා බිම තෝරන්න',
    tamil: 'பயிர் பதிவு செய்யவும்',
    primary: '#168B61',
    secondary: '#75B9D4',
    highlight: '#D8B45A',
    accentGlow: 'rgba(117, 185, 212, 0.2)',
    soil: '#2B3A35',
  },
  paddy: {
    id: 'paddy',
    label: 'Paddy',
    sinhala: 'වී',
    tamil: 'நெல்',
    primary: '#168B61',
    secondary: '#83B85C',
    highlight: '#D8B45A',
    accentGlow: 'rgba(131, 184, 92, 0.26)',
    soil: '#274233',
  },
  tomato: {
    id: 'tomato',
    label: 'Tomato',
    sinhala: 'තක්කාලි',
    tamil: 'தக்காளி',
    primary: '#19895E',
    secondary: '#E05D44',
    highlight: '#F3BE5B',
    accentGlow: 'rgba(224, 93, 68, 0.24)',
    soil: '#4B3729',
  },
  chilli: {
    id: 'chilli',
    label: 'Chilli',
    sinhala: 'මිරිස්',
    tamil: 'மிளகாய்',
    primary: '#168B61',
    secondary: '#D94A38',
    highlight: '#98C764',
    accentGlow: 'rgba(217, 74, 56, 0.24)',
    soil: '#4E3929',
  },
  carrot: {
    id: 'carrot',
    label: 'Carrot',
    sinhala: 'කැරට්',
    tamil: 'கேரட்',
    primary: '#2A9560',
    secondary: '#E5853E',
    highlight: '#83B85C',
    accentGlow: 'rgba(229, 133, 62, 0.24)',
    soil: '#523C2C',
  },
  potato: {
    id: 'potato',
    label: 'Potato',
    sinhala: 'අර්තාපල්',
    tamil: 'உருளைக்கிழங்கு',
    primary: '#1F856B',
    secondary: '#C9A776',
    highlight: '#75B9D4',
    accentGlow: 'rgba(117, 185, 212, 0.24)',
    soil: '#4D3C2D',
  },
  extended: {
    id: 'extended',
    label: 'Crop',
    sinhala: 'බෝග',
    tamil: 'பயிர்',
    primary: '#168B61',
    secondary: '#83B85C',
    highlight: '#75B9D4',
    accentGlow: 'rgba(117, 185, 212, 0.22)',
    soil: '#384632',
  },
};

export function resolveCropPalette(cropId?: string): CropPaletteToken {
  if (cropId === 'neutral') return CROP_PALETTES.neutral;
  if (
    cropId === 'paddy' ||
    cropId === 'tomato' ||
    cropId === 'chilli' ||
    cropId === 'carrot' ||
    cropId === 'potato'
  ) {
    return CROP_PALETTES[cropId];
  }
  return CROP_PALETTES.extended;
}
