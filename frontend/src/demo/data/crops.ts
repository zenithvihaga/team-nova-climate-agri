export type CropId = 'paddy' | 'chilli' | 'tomato' | 'carrot' | 'potato' | string;

export interface CropCatalogItem {
  id: CropId;
  name: string;
  sinhala_name: string;
  tamil_name: string;
  scientific_name: string;
  is_core_pilot: boolean;
  category: 'grain' | 'spice' | 'fruit_vegetable' | 'root_tuber' | 'legume';
  duration_days_min: number;
  duration_days_max: number;
  seasons: ('Maha' | 'Yala' | 'Both')[];
  water_requirement: 'high' | 'moderate' | 'low_moderate';
  soil_preference: string;
  optimal_temp_c: [number, number];
  growth_stages: string[];
  common_diseases: string[];
  image_url?: string;
  estimated_cost_per_acre_lkr: number;
  /** Per-acre split of estimated_cost_per_acre_lkr; the four parts always sum to it. */
  cost_breakdown_per_acre_lkr: { seed: number; fertilizer: number; labour: number; other: number };
  expected_yield_kg_per_acre: [number, number];
  cultivation_notes: string;
  impact_coefficients: {
    water_litres_per_acre_task: number;
    fertilizer_kg_per_acre_task: number;
    energy_kwh_per_acre_task: number;
    co2e_kg_per_task: number;
    lkr_saved_per_task: number;
  };
}

export const CROP_CATALOG: CropCatalogItem[] = [
  {
    id: 'paddy',
    name: 'Paddy (Rice)',
    sinhala_name: 'වී (Paddy)',
    tamil_name: 'நெல் (Paddy)',
    scientific_name: 'Oryza sativa',
    is_core_pilot: true,
    category: 'grain',
    duration_days_min: 90,
    duration_days_max: 120,
    seasons: ['Maha', 'Yala'],
    water_requirement: 'high',
    soil_preference: 'Alluvial clay-loam with pH 5.5–6.8 and bund water retention',
    optimal_temp_c: [22, 32],
    growth_stages: [
      'Land Preparation & Sowing',
      'Seedling Establishment',
      'Active Tillering',
      'Panicle Initiation',
      'Heading & Flowering',
      'Grain Filling & Ripening',
    ],
    common_diseases: ['Rice Blast (Pyricularia oryzae)', 'Bacterial Leaf Blight', 'Sheath Blight'],
    image_url: '/src/assets/images/crop_paddy_vista_1796669306194.jpg',
    estimated_cost_per_acre_lkr: 110000, // = data/crops.json cost_per_acre_rs.total
    cost_breakdown_per_acre_lkr: { seed: 12000, fertilizer: 28000, labour: 48000, other: 22000 },
    expected_yield_kg_per_acre: [1850, 2400],
    cultivation_notes:
      'Alternate Wetting and Drying (AWD) reduces standing water demand by ~20–25% while suppressing methane emissions during vegetative tillering.',
    impact_coefficients: {
      water_litres_per_acre_task: 1850,
      fertilizer_kg_per_acre_task: 4.5,
      energy_kwh_per_acre_task: 3.2,
      co2e_kg_per_task: 6.8,
      lkr_saved_per_task: 1450,
    },
  },
  {
    id: 'chilli',
    name: 'Chilli',
    sinhala_name: 'මිරිස් (Miris)',
    tamil_name: 'மிளகாய் (Milakai)',
    scientific_name: 'Capsicum annuum',
    is_core_pilot: true,
    category: 'spice',
    duration_days_min: 110,
    duration_days_max: 150,
    seasons: ['Maha', 'Yala'],
    water_requirement: 'moderate',
    soil_preference: 'Well-drained reddish-brown earths or sandy loam, pH 6.0–7.0',
    optimal_temp_c: [20, 31],
    growth_stages: [
      'Nursery & Transplanting',
      'Vegetative Branching',
      'Flowering Initiation',
      'Pod Development',
      'Red/Green Harvesting',
    ],
    common_diseases: ['Chilli Leaf Curl Complex', 'Anthracnose Fruit Rot', 'Bacterial Wilt'],
    image_url: '/src/assets/images/crop_chilli_field_1796669306148.jpg',
    estimated_cost_per_acre_lkr: 225000, // = data/crops.json cost_per_acre_rs.total
    cost_breakdown_per_acre_lkr: { seed: 18000, fertilizer: 52000, labour: 115000, other: 40000 },
    expected_yield_kg_per_acre: [1100, 1650],
    cultivation_notes:
      'Avoid waterlogging around the collar zone; raised beds and mulching reduce dry-zone evapotranspiration and thrips vector pressure.',
    impact_coefficients: {
      water_litres_per_acre_task: 920,
      fertilizer_kg_per_acre_task: 3.4,
      energy_kwh_per_acre_task: 2.6,
      co2e_kg_per_task: 4.1,
      lkr_saved_per_task: 1680,
    },
  },
  {
    id: 'tomato',
    name: 'Tomato',
    sinhala_name: 'තක්කාලි (Thakkali)',
    tamil_name: 'தக்காளி (Thakkali)',
    scientific_name: 'Solanum lycopersicum',
    is_core_pilot: true,
    category: 'fruit_vegetable',
    duration_days_min: 85,
    duration_days_max: 115,
    seasons: ['Maha', 'Yala'],
    water_requirement: 'moderate',
    soil_preference: 'Fertile, well-drained loam rich in organic matter, pH 6.0–6.8',
    optimal_temp_c: [18, 28],
    growth_stages: [
      'Nursery & Transplanting',
      'Early Vine & Staking',
      'Flowering & Pollination',
      'Fruit Setting',
      'Breaker & Harvest',
    ],
    common_diseases: ['Late Blight (Phytophthora infestans)', 'Early Blight', 'Bacterial Wilt'],
    image_url: '/src/assets/images/crop_tomato_vine_1796669306201.jpg',
    estimated_cost_per_acre_lkr: 230000, // = data/crops.json cost_per_acre_rs.total
    cost_breakdown_per_acre_lkr: { seed: 22000, fertilizer: 55000, labour: 105000, other: 48000 },
    expected_yield_kg_per_acre: [6500, 9200],
    cultivation_notes:
      'Trellising and basal-only watering keep lower leaves dry, significantly lowering blight spread during wet highland mornings.',
    impact_coefficients: {
      water_litres_per_acre_task: 1050,
      fertilizer_kg_per_acre_task: 3.8,
      energy_kwh_per_acre_task: 2.4,
      co2e_kg_per_task: 4.4,
      lkr_saved_per_task: 1790,
    },
  },
  {
    id: 'carrot',
    name: 'Carrot',
    sinhala_name: 'කැරට් (Carrot)',
    tamil_name: 'காரட் (Carrot)',
    scientific_name: 'Daucus carota',
    is_core_pilot: true,
    category: 'root_tuber',
    duration_days_min: 85,
    duration_days_max: 105,
    seasons: ['Both'],
    water_requirement: 'moderate',
    soil_preference: 'Deep, stone-free sandy loam or highland humic soil, pH 6.0–6.8',
    optimal_temp_c: [14, 22],
    growth_stages: [
      'Seedbed & Germination',
      'Thinning & Early Leaves',
      'Taproot Elongation',
      'Root Bulking',
      'Harvest Maturity',
    ],
    common_diseases: ['Alternaria Leaf Blight', 'Soft Rot', 'Root-Knot Nematode'],
    image_url: '/src/assets/images/crop_highland_root_1796669306755.jpg',
    estimated_cost_per_acre_lkr: 235000, // = data/crops.json cost_per_acre_rs.total
    cost_breakdown_per_acre_lkr: { seed: 32000, fertilizer: 58000, labour: 110000, other: 35000 },
    expected_yield_kg_per_acre: [5500, 7800],
    cultivation_notes:
      'Contour raised beds prevent highland soil erosion during intense rains and protect developing taproots from cracking.',
    impact_coefficients: {
      water_litres_per_acre_task: 760,
      fertilizer_kg_per_acre_task: 3.2,
      energy_kwh_per_acre_task: 1.9,
      co2e_kg_per_task: 3.5,
      lkr_saved_per_task: 1520,
    },
  },
  {
    id: 'potato',
    name: 'Potato',
    sinhala_name: 'අර්තාපල් (Arthapal)',
    tamil_name: 'உருளைக்கிழங்கு (Urulaikizhangu)',
    scientific_name: 'Solanum tuberosum',
    is_core_pilot: true,
    category: 'root_tuber',
    duration_days_min: 90,
    duration_days_max: 115,
    seasons: ['Maha', 'Yala'],
    water_requirement: 'moderate',
    soil_preference: 'Deep, friable highland loam with good drainage, pH 5.5–6.5',
    optimal_temp_c: [15, 22],
    growth_stages: [
      'Seed Tuber Sprouting',
      'Vegetative Canopy',
      'Earthing Up & Tuber Initiation',
      'Tuber Bulking',
      'Haulm Maturation & Harvest',
    ],
    common_diseases: ['Late Blight', 'Bacterial Wilt (Brown Rot)', 'Black Scurf'],
    image_url: '/src/assets/images/crop_highland_root_1796669306755.jpg',
    estimated_cost_per_acre_lkr: 380000, // = data/crops.json cost_per_acre_rs.total
    cost_breakdown_per_acre_lkr: { seed: 145000, fertilizer: 72000, labour: 118000, other: 45000 },
    expected_yield_kg_per_acre: [5200, 7200],
    cultivation_notes:
      'Timely earthing-up shields tubers from greening and rain washout; monitor cool misty nights for late blight spore pressure.',
    impact_coefficients: {
      water_litres_per_acre_task: 880,
      fertilizer_kg_per_acre_task: 4.1,
      energy_kwh_per_acre_task: 2.2,
      co2e_kg_per_task: 4.3,
      lkr_saved_per_task: 1920,
    },
  },
  {
    id: 'big_onion',
    name: 'Big Onion',
    sinhala_name: 'ලොකු ලූනු',
    tamil_name: 'பெரிய வெங்காயம்',
    scientific_name: 'Allium cepa',
    is_core_pilot: false,
    category: 'root_tuber',
    duration_days_min: 95,
    duration_days_max: 115,
    seasons: ['Yala'],
    water_requirement: 'low_moderate',
    soil_preference: 'Well-drained reddish-brown earths, pH 6.0–7.0',
    optimal_temp_c: [21, 30],
    growth_stages: ['Nursery', 'Transplanting', 'Bulb Initiation', 'Bulb Maturation', 'Curing'],
    common_diseases: ['Purple Blotch', 'Twister Disease'],
    estimated_cost_per_acre_lkr: 210000,
    cost_breakdown_per_acre_lkr: { seed: 60000, fertilizer: 45000, labour: 75000, other: 30000 }, // Planning estimate (not in data/crops.json): seed bulbs are the largest input.
    expected_yield_kg_per_acre: [4800, 6800],
    cultivation_notes: 'Stop irrigation 10–14 days before harvest to improve bulb curing and reduce post-harvest rot.',
    impact_coefficients: {
      water_litres_per_acre_task: 720,
      fertilizer_kg_per_acre_task: 3.0,
      energy_kwh_per_acre_task: 2.1,
      co2e_kg_per_task: 3.4,
      lkr_saved_per_task: 1400,
    },
  },
  {
    id: 'green_gram',
    name: 'Green Gram (Mung)',
    sinhala_name: 'මුං ඇට',
    tamil_name: 'பாசிப்பயறு',
    scientific_name: 'Vigna radiata',
    is_core_pilot: false,
    category: 'legume',
    duration_days_min: 60,
    duration_days_max: 75,
    seasons: ['Yala', 'Maha'],
    water_requirement: 'low_moderate',
    soil_preference: 'Well-drained sandy loam to clay loam, pH 6.0–7.2',
    optimal_temp_c: [24, 34],
    growth_stages: ['Emergence', 'Vegetative', 'Flowering', 'Pod Filling', 'Harvest'],
    common_diseases: ['Mungbean Yellow Mosaic Virus', 'Powdery Mildew'],
    estimated_cost_per_acre_lkr: 54000,
    cost_breakdown_per_acre_lkr: { seed: 8000, fertilizer: 6000, labour: 28000, other: 12000 }, // Planning estimate (not in data/crops.json): a legume needs little nitrogen.
    expected_yield_kg_per_acre: [450, 680],
    cultivation_notes: 'Fixes atmospheric nitrogen in paddy-fallow rotations, lowering synthetic urea need for the following season.',
    impact_coefficients: {
      water_litres_per_acre_task: 520,
      fertilizer_kg_per_acre_task: 2.5,
      energy_kwh_per_acre_task: 1.4,
      co2e_kg_per_task: 3.1,
      lkr_saved_per_task: 980,
    },
  },
];

export function getCropById(cropId: string): CropCatalogItem | undefined {
  return CROP_CATALOG.find((c) => c.id === cropId.toLowerCase());
}
