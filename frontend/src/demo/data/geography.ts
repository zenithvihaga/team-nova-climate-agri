export interface GNDivision {
  id: string;
  name: string;
  lat: number;
  lng: number;
  agro_zone: 'wet_lowland' | 'dry_zone' | 'upcountry_wet';
}

export interface DSDivision {
  id: string;
  name: string;
  district_id: string;
  district_name: string;
  lat: number;
  lng: number;
  agro_zone: 'wet_lowland' | 'dry_zone' | 'upcountry_wet';
  elevation_m: number;
  flood_prone: boolean;
  gn_divisions: GNDivision[];
}

export interface District {
  id: string;
  name: string;
  province: string;
  lat: number;
  lng: number;
}

export const PILOT_DISTRICTS: District[] = [
  { id: 'kalutara', name: 'Kalutara', province: 'Western', lat: 6.5854, lng: 80.0607 },
  { id: 'anuradhapura', name: 'Anuradhapura', province: 'North Central', lat: 8.3114, lng: 80.4037 },
  { id: 'nuwara_eliya', name: 'Nuwara Eliya', province: 'Central', lat: 6.9497, lng: 80.7891 },
];

export const PILOT_DS_DIVISIONS: DSDivision[] = [
  // Kalutara District (4 DS Divisions)
  {
    id: 'bulathsinhala',
    name: 'Bulathsinhala',
    district_id: 'kalutara',
    district_name: 'Kalutara',
    lat: 6.6475,
    lng: 80.1742,
    agro_zone: 'wet_lowland',
    elevation_m: 38,
    flood_prone: true,
    gn_divisions: [
      { id: 'bul-01', name: 'Bulathsinhala North (Pilot GN-01)', lat: 6.654, lng: 80.172, agro_zone: 'wet_lowland' },
      { id: 'bul-02', name: 'Halwatura (Pilot GN-02)', lat: 6.638, lng: 80.186, agro_zone: 'wet_lowland' },
      { id: 'bul-03', name: 'Govinna (Pilot GN-03)', lat: 6.621, lng: 80.158, agro_zone: 'wet_lowland' },
      { id: 'bul-04', name: 'Ihala Welgama (Pilot GN-04)', lat: 6.662, lng: 80.194, agro_zone: 'wet_lowland' },
    ],
  },
  {
    id: 'agalawatta',
    name: 'Agalawatta',
    district_id: 'kalutara',
    district_name: 'Kalutara',
    lat: 6.5444,
    lng: 80.1542,
    agro_zone: 'wet_lowland',
    elevation_m: 44,
    flood_prone: true,
    gn_divisions: [
      { id: 'aga-01', name: 'Agalawatta Central (Pilot GN-01)', lat: 6.546, lng: 80.156, agro_zone: 'wet_lowland' },
      { id: 'aga-02', name: 'Pimbura (Pilot GN-02)', lat: 6.558, lng: 80.168, agro_zone: 'wet_lowland' },
      { id: 'aga-03', name: 'Kithulgoda (Pilot GN-03)', lat: 6.531, lng: 80.141, agro_zone: 'wet_lowland' },
    ],
  },
  {
    id: 'palindanuwara',
    name: 'Palindanuwara',
    district_id: 'kalutara',
    district_name: 'Kalutara',
    lat: 6.5333,
    lng: 80.2333,
    agro_zone: 'wet_lowland',
    elevation_m: 62,
    flood_prone: true,
    gn_divisions: [
      { id: 'pal-01', name: 'Baduraliya (Pilot GN-01)', lat: 6.537, lng: 80.231, agro_zone: 'wet_lowland' },
      { id: 'pal-02', name: 'Kelinkanda (Pilot GN-02)', lat: 6.518, lng: 80.246, agro_zone: 'wet_lowland' },
      { id: 'pal-03', name: 'Molkawa (Pilot GN-03)', lat: 6.549, lng: 80.219, agro_zone: 'wet_lowland' },
    ],
  },
  {
    id: 'beruwala',
    name: 'Beruwala',
    district_id: 'kalutara',
    district_name: 'Kalutara',
    lat: 6.4788,
    lng: 79.9828,
    agro_zone: 'wet_lowland',
    elevation_m: 12,
    flood_prone: false,
    gn_divisions: [
      { id: 'ber-01', name: 'Payagala South (Pilot GN-01)', lat: 6.512, lng: 79.978, agro_zone: 'wet_lowland' },
      { id: 'ber-02', name: 'Maggona East (Pilot GN-02)', lat: 6.495, lng: 79.991, agro_zone: 'wet_lowland' },
      { id: 'ber-03', name: 'Kaluwamodara (Pilot GN-03)', lat: 6.458, lng: 79.994, agro_zone: 'wet_lowland' },
    ],
  },

  // Anuradhapura District (4 DS Divisions)
  {
    id: 'nuwaragam_palatha',
    name: 'Nuwaragam Palatha',
    district_id: 'anuradhapura',
    district_name: 'Anuradhapura',
    lat: 8.335,
    lng: 80.388,
    agro_zone: 'dry_zone',
    elevation_m: 89,
    flood_prone: false,
    gn_divisions: [
      { id: 'nuw-01', name: 'Mihinthale Road West (Pilot GN-01)', lat: 8.342, lng: 80.402, agro_zone: 'dry_zone' },
      { id: 'nuw-02', name: 'Pahala Halmillawa (Pilot GN-02)', lat: 8.319, lng: 80.371, agro_zone: 'dry_zone' },
      { id: 'nuw-03', name: 'Thuruwila Tank (Pilot GN-03)', lat: 8.275, lng: 80.409, agro_zone: 'dry_zone' },
    ],
  },
  {
    id: 'kekirawa',
    name: 'Kekirawa',
    district_id: 'anuradhapura',
    district_name: 'Anuradhapura',
    lat: 8.0394,
    lng: 80.5975,
    agro_zone: 'dry_zone',
    elevation_m: 142,
    flood_prone: false,
    gn_divisions: [
      { id: 'kek-01', name: 'Kekirawa Town West (Pilot GN-01)', lat: 8.042, lng: 80.592, agro_zone: 'dry_zone' },
      { id: 'kek-02', name: 'Madatugama (Pilot GN-02)', lat: 8.012, lng: 80.614, agro_zone: 'dry_zone' },
      { id: 'kek-03', name: 'Maradankadawala (Pilot GN-03)', lat: 8.106, lng: 80.562, agro_zone: 'dry_zone' },
    ],
  },
  {
    id: 'thambuttegama',
    name: 'Thambuttegama',
    district_id: 'anuradhapura',
    district_name: 'Anuradhapura',
    lat: 8.1517,
    lng: 80.2969,
    agro_zone: 'dry_zone',
    elevation_m: 96,
    flood_prone: false,
    gn_divisions: [
      { id: 'tha-01', name: 'Thambuttegama New Town (Pilot GN-01)', lat: 8.153, lng: 80.299, agro_zone: 'dry_zone' },
      { id: 'tha-02', name: 'Rajanganaya Track 05 (Pilot GN-02)', lat: 8.131, lng: 80.268, agro_zone: 'dry_zone' },
      { id: 'tha-03', name: 'Nallachchiya (Pilot GN-03)', lat: 8.174, lng: 80.312, agro_zone: 'dry_zone' },
    ],
  },
  {
    id: 'medawachchiya',
    name: 'Medawachchiya',
    district_id: 'anuradhapura',
    district_name: 'Anuradhapura',
    lat: 8.5408,
    lng: 80.4919,
    agro_zone: 'dry_zone',
    elevation_m: 78,
    flood_prone: false,
    gn_divisions: [
      { id: 'med-01', name: 'Medawachchiya East (Pilot GN-01)', lat: 8.544, lng: 80.498, agro_zone: 'dry_zone' },
      { id: 'med-02', name: 'Poonewa (Pilot GN-02)', lat: 8.562, lng: 80.471, agro_zone: 'dry_zone' },
      { id: 'med-03', name: 'Kadawath Rambewa (Pilot GN-03)', lat: 8.518, lng: 80.506, agro_zone: 'dry_zone' },
    ],
  },

  // Nuwara Eliya District (4 DS Divisions)
  {
    id: 'nuwara_eliya',
    name: 'Nuwara Eliya',
    district_id: 'nuwara_eliya',
    district_name: 'Nuwara Eliya',
    lat: 6.9497,
    lng: 80.7891,
    agro_zone: 'upcountry_wet',
    elevation_m: 1868,
    flood_prone: false,
    gn_divisions: [
      { id: 'nel-01', name: 'Kandapola (Pilot GN-01)', lat: 6.968, lng: 80.831, agro_zone: 'upcountry_wet' },
      { id: 'nel-02', name: 'Seetha Eliya (Pilot GN-02)', lat: 6.931, lng: 80.811, agro_zone: 'upcountry_wet' },
      { id: 'nel-03', name: 'Meepilimana (Pilot GN-03)', lat: 6.918, lng: 80.774, agro_zone: 'upcountry_wet' },
    ],
  },
  {
    id: 'walapane',
    name: 'Walapane',
    district_id: 'nuwara_eliya',
    district_name: 'Nuwara Eliya',
    lat: 7.0569,
    lng: 80.8694,
    agro_zone: 'upcountry_wet',
    elevation_m: 1410,
    flood_prone: false,
    gn_divisions: [
      { id: 'wal-01', name: 'Walapane Bazaar (Pilot GN-01)', lat: 7.059, lng: 80.868, agro_zone: 'upcountry_wet' },
      { id: 'wal-02', name: 'Ragala (Pilot GN-02)', lat: 7.018, lng: 80.848, agro_zone: 'upcountry_wet' },
      { id: 'wal-03', name: 'Nildandahinna (Pilot GN-03)', lat: 7.092, lng: 80.841, agro_zone: 'upcountry_wet' },
    ],
  },
  {
    id: 'hanguranketha',
    name: 'Hanguranketha',
    district_id: 'nuwara_eliya',
    district_name: 'Nuwara Eliya',
    lat: 7.1636,
    lng: 80.7858,
    agro_zone: 'upcountry_wet',
    elevation_m: 890,
    flood_prone: false,
    gn_divisions: [
      { id: 'han-01', name: 'Rikillagaskada (Pilot GN-01)', lat: 7.145, lng: 80.776, agro_zone: 'upcountry_wet' },
      { id: 'han-02', name: 'Hanguranketha Town (Pilot GN-02)', lat: 7.164, lng: 80.786, agro_zone: 'upcountry_wet' },
      { id: 'han-03', name: 'Diyathalawa Valley (Pilot GN-03)', lat: 7.181, lng: 80.799, agro_zone: 'upcountry_wet' },
    ],
  },
  {
    id: 'kotmale',
    name: 'Kotmale',
    district_id: 'nuwara_eliya',
    district_name: 'Nuwara Eliya',
    lat: 7.0394,
    lng: 80.6083,
    agro_zone: 'upcountry_wet',
    elevation_m: 980,
    flood_prone: true,
    gn_divisions: [
      { id: 'kot-01', name: 'Pundaluoya (Pilot GN-01)', lat: 7.022, lng: 80.664, agro_zone: 'upcountry_wet' },
      { id: 'kot-02', name: 'Maswela (Pilot GN-02)', lat: 7.049, lng: 80.614, agro_zone: 'upcountry_wet' },
      { id: 'kot-03', name: 'Sangilipalama (Pilot GN-03)', lat: 7.061, lng: 80.588, agro_zone: 'upcountry_wet' },
    ],
  },
];

export function findDSDivision(dsId: string): DSDivision | undefined {
  return PILOT_DS_DIVISIONS.find(
    (d) => d.id === dsId || d.name.toLowerCase() === dsId.toLowerCase()
  );
}
