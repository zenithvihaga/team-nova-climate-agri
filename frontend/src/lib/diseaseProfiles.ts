/**
 * Plant Doctor disease profiles for the structured result view.
 *
 * Names, symptoms, general guidance and rain sensitivity are copied from data/diseases.json
 * (read-only for the frontend). Overview, cause and the favourable-weather ranges are general
 * plant-pathology reference text added here; they never change a diagnosis, never carry a
 * chemical or dose, and the weather comparison below is deterministic (no AI).
 * Sinhala/Tamil text is provisional: native review required.
 */
export type Lang = 'en' | 'si' | 'ta';
type Text = Record<Lang, string>;

export interface DiseaseProfile {
  disease_id: string;
  crop_id: string;
  name: Text;
  /** Pathogen type and scientific name. */
  pathogen: string;
  overview: Text;
  cause: Text;
  symptoms_en: string;
  general_guidance_en: string[];
  rain_sensitive: boolean;
  favourable: {
    humidity_min?: number;
    humidity_max?: number;
    temp_c: [number, number];
    /** How rain changes the risk for this disease. */
    rain: 'spreads' | 'reduces_vectors' | 'soil_water_spreads';
  };
}

export const DISEASE_PROFILES: DiseaseProfile[] = [
  {
    disease_id: 'paddy_blast',
    crop_id: 'paddy',
    name: {
      en: 'Paddy Blast (Leaf & Neck Blast)',
      si: 'වී කොළ පාළු රෝගය (බ්ලාස්ට්)',
      ta: 'நெல் குலை நோய் (பிளாஸ்ட்)',
    },
    pathogen: 'Fungus · Magnaporthe oryzae (Pyricularia oryzae)',
    overview: {
      en: 'One of the most damaging paddy diseases. It attacks leaves, nodes and the panicle neck; neck blast can leave panicles empty and white.',
      si: 'වී වගාවට වැඩිම හානියක් කරන රෝගවලින් එකකි. කොළ, ගැට සහ කරල් බෙල්ල වලට හානි කරයි; බෙල්ල පාළුව නිසා කරල් හිස් වී සුදු පැහැ විය හැක.',
      ta: 'நெல்லுக்கு அதிக சேதம் விளைவிக்கும் நோய்களில் ஒன்று. இலை, கணு, கதிர்க் கழுத்து ஆகியவற்றைத் தாக்கும்; கழுத்து நோயால் கதிர்கள் வெறுமையாகி வெண்மையாகலாம்.',
    },
    cause: {
      en: 'Fungal spores spread by wind and dew. Long leaf wetness, high humidity, cloudy weather and too much nitrogen (urea) make infection more likely.',
      si: 'දිලීර බීජාණු සුළඟ හා පිනි මගින් පැතිරේ. කොළ දිගු වේලාවක් තෙත්ව තිබීම, ඉහළ ආර්ද්‍රතාව, වලාකුළු සහිත කාලගුණය සහ අධික නයිට්‍රජන් (යූරියා) රෝගය වැඩි කරයි.',
      ta: 'பூஞ்சை வித்துகள் காற்று மற்றும் பனி மூலம் பரவும். நீண்ட நேர இலை ஈரம், அதிக ஈரப்பதம், மேகமூட்டம், அதிக நைட்ரஜன் (யூரியா) தொற்றை அதிகரிக்கும்.',
    },
    symptoms_en:
      'Spindle-shaped spots with grey-white centers and reddish-brown margins on leaves; dark brown lesions on nodes and panicle neck causing grain breakage or empty white panicles.',
    general_guidance_en: [
      'Avoid excessive nitrogen (urea) top-dressing and split fertilizer applications according to DOA leaf colour chart guidance.',
      'Maintain proper field water management and avoid prolonged moisture stress or dense overcrowded planting.',
      'Remove and destroy severely infected straw and stubble after harvest, and select DOA-recommended blast-resistant paddy varieties for the next season.',
    ],
    rain_sensitive: true,
    favourable: { humidity_min: 90, temp_c: [20, 28], rain: 'spreads' },
  },
  {
    disease_id: 'paddy_bacterial_leaf_blight',
    crop_id: 'paddy',
    name: {
      en: 'Paddy Bacterial Leaf Blight',
      si: 'වී බැක්ටීරියා කොළ අංගමාරය',
      ta: 'நெல் பாக்டீரியா இலை கருகல் நோய்',
    },
    pathogen: 'Bacterium · Xanthomonas oryzae pv. oryzae',
    overview: {
      en: 'A bacterial disease that dries leaves from the tips and edges. Young seedlings can wilt suddenly (kresek).',
      si: 'කොළ අග සහ දාරවලින් වියළී යන බැක්ටීරියා රෝගයකි. ළපටි පැළ හදිසියේ මැලවී යා හැක (ක්‍රෙසෙක්).',
      ta: 'இலை நுனி மற்றும் ஓரங்களிலிருந்து காயவைக்கும் பாக்டீரியா நோய். இளம் நாற்றுகள் திடீரென வாடலாம் (கிரெசெக்).',
    },
    cause: {
      en: 'Bacteria enter through leaf wounds and pores. Wind-driven rain, flood water flowing between fields and heavy nitrogen spread it quickly.',
      si: 'බැක්ටීරියා කොළ තුවාල සහ සිදුරු හරහා ඇතුළු වේ. සුළං සහිත වැසි, කෙත් අතර ගලන ගංවතුර ජලය සහ අධික නයිට්‍රජන් මගින් ඉක්මනින් පැතිරේ.',
      ta: 'பாக்டீரியா இலைக் காயங்கள், துளைகள் வழியாக நுழையும். காற்றுடன் கூடிய மழை, வயல்களுக்கிடையே ஓடும் வெள்ளநீர், அதிக நைட்ரஜன் இதை வேகமாகப் பரப்பும்.',
    },
    symptoms_en:
      'Water-soaked yellow-to-orange stripes starting from leaf tips or margins with wavy edges that turn dry and greyish-white; sudden wilting (kresek) in young seedlings.',
    general_guidance_en: [
      'Drain excess standing water from affected paddy bays temporarily and avoid field-to-field water flow from infected plots.',
      'Reduce or delay nitrogen fertilizer application until plants recover and keep field bunds free of host weeds.',
      'Use certified disease-free seed and DOA-recommended tolerant varieties in flood-prone tracts.',
    ],
    rain_sensitive: true,
    favourable: { humidity_min: 70, temp_c: [25, 34], rain: 'spreads' },
  },
  {
    disease_id: 'chilli_leaf_curl',
    crop_id: 'chilli',
    name: { en: 'Chilli Leaf Curl Complex', si: 'මිරිස් කොළ කොඩවීමේ රෝගය', ta: 'மிளகாய் இலை சுருட்டு நோய்' },
    pathogen: 'Virus complex · Chilli leaf curl begomoviruses, with thrips and mites',
    overview: {
      en: 'Young leaves curl, pucker and stay small; plants become stunted and drop flowers, so yield falls sharply.',
      si: 'ළපටි කොළ කොඩ වී, රැලි වී කුඩාව පවතී; පැළ කුරු වී මල් හැලී යන නිසා අස්වැන්න බොහෝ සෙයින් අඩු වේ.',
      ta: 'இளம் இலைகள் சுருண்டு, சுருங்கி சிறியதாக இருக்கும்; செடிகள் குட்டையாகி பூக்கள் உதிர்வதால் விளைச்சல் கடுமையாகக் குறையும்.',
    },
    cause: {
      en: 'Whiteflies carry the virus from plant to plant; thrips and mites add to the damage. Hot, dry spells increase these sap-sucking pests.',
      si: 'සුදු මැස්සා වෛරසය පැළයෙන් පැළයට ගෙන යයි; තිරිපස් සහ මයිටාවන් හානිය වැඩි කරයි. උණුසුම්, වියළි කාලවලදී මෙම යුෂ උරා බොන පළිබෝධකයින් වැඩි වේ.',
      ta: 'வெள்ளை ஈக்கள் வைரஸை செடியிலிருந்து செடிக்குப் பரப்பும்; இலைப்பேன், சிலந்திப்பேன் சேதத்தை அதிகரிக்கும். வெப்பமான வறண்ட காலங்களில் இவை பெருகும்.',
    },
    symptoms_en:
      'Upward or downward curling and puckering of young leaves, thickened leaf veins, shortened internodes, stunted plants, and flower drop caused by thrips, mites, and whitefly-transmitted viruses.',
    general_guidance_en: [
      'Uproot and safely dispose of severely virus-stunted plants early to prevent spread to healthy plants.',
      'Control sap-sucking vectors (thrips, mites, whiteflies) using yellow/blue sticky traps, clean nursery netting, and proper weed sanitation around borders.',
      'Avoid excess nitrogen fertilization and maintain steady soil moisture without waterlogging.',
    ],
    rain_sensitive: false,
    favourable: { humidity_max: 70, temp_c: [25, 35], rain: 'reduces_vectors' },
  },
  {
    disease_id: 'chilli_anthracnose',
    crop_id: 'chilli',
    name: {
      en: 'Chilli Anthracnose (Fruit Rot & Dieback)',
      si: 'මිරිස් ඇන්ත්‍රැක්නෝස් (කරල් කුණුවීම)',
      ta: 'மிளகாய் பழ அழுகல் நோய் (ஆந்த்ராக்னோஸ்)',
    },
    pathogen: 'Fungus · Colletotrichum species',
    overview: {
      en: 'Causes sunken dark spots and rot on ripening pods and dieback of tender branches, mostly in wet weather.',
      si: 'ඉදෙන කරල්වල ගිලුණු තද පැහැති ලප සහ කුණුවීමක් ද, ළපටි අතු මැරී යාමක් ද ඇති කරයි; බොහෝ විට තෙත් කාලගුණයේදී.',
      ta: 'பழுக்கும் காய்களில் குழிந்த கருமையான புள்ளிகள், அழுகல், இளம் கிளைகள் காய்தல் ஆகியவற்றை ஏற்படுத்தும்; பெரும்பாலும் ஈர காலநிலையில்.',
    },
    cause: {
      en: 'Fungal spores splash from infected pods and debris during rain. Warm, humid weather and wet foliage help it spread.',
      si: 'වැසි අතරතුර ආසාදිත කරල් සහ අපද්‍රව්‍යවලින් දිලීර බීජාණු විසිරේ. උණුසුම්, තෙත් කාලගුණය සහ තෙත් පත්‍ර පැතිරීමට උපකාරී වේ.',
      ta: 'மழையின்போது பாதிக்கப்பட்ட காய்கள், கழிவுகளிலிருந்து பூஞ்சை வித்துகள் தெறிக்கும். வெப்பமான ஈரமான காலநிலையும் ஈர இலைகளும் பரவலுக்கு உதவும்.',
    },
    symptoms_en:
      'Sunken circular dark lesions with concentric rings of pink-to-black spore masses on ripening pods, leading to pod rot and dieback of tender branches during wet weather.',
    general_guidance_en: [
      'Pick and remove all infected and rotting chilli pods immediately into a sealed bag rather than leaving them in the field.',
      'Improve plant spacing, staking, and drainage so foliage dries quickly after morning dew or rain.',
      'Use disease-free seed and practice crop rotation away from solanaceous crops for at least two seasons.',
    ],
    rain_sensitive: true,
    favourable: { humidity_min: 80, temp_c: [24, 30], rain: 'spreads' },
  },
  {
    disease_id: 'tomato_late_blight',
    crop_id: 'tomato',
    name: { en: 'Tomato Late Blight', si: 'තක්කාලි පසු අංගමාරය', ta: 'தக்காளி பின் இலை கருகல் நோய்' },
    pathogen: 'Water mould (oomycete) · Phytophthora infestans',
    overview: {
      en: 'A fast-moving disease of leaves, stems and fruit. In cool, wet weather it can destroy a field within days.',
      si: 'කොළ, කඳ සහ ගෙඩිවලට වේගයෙන් පැතිරෙන රෝගයකි. සිසිල්, තෙත් කාලගුණයේදී දින කිහිපයකින් වගාවක් විනාශ කළ හැක.',
      ta: 'இலை, தண்டு, பழங்களை வேகமாகத் தாக்கும் நோய். குளிர்ந்த ஈரமான காலநிலையில் சில நாட்களில் வயலையே அழிக்கலாம்.',
    },
    cause: {
      en: 'Spores spread by wind and rain splash and need wet leaves to infect. Cool nights, mist and long humid spells favour it.',
      si: 'බීජාණු සුළඟ සහ වැසි විසිරීම මගින් පැතිරෙන අතර ආසාදනයට තෙත් කොළ අවශ්‍ය වේ. සිසිල් රාත්‍රී, මීදුම සහ දිගු තෙත් කාල එයට හිතකර වේ.',
      ta: 'வித்துகள் காற்று, மழைத் தெறிப்பு மூலம் பரவும்; தொற்றுக்கு ஈர இலைகள் தேவை. குளிர்ந்த இரவுகள், மூடுபனி, நீண்ட ஈரப்பதக் காலம் சாதகமானவை.',
    },
    symptoms_en:
      'Irregular dark water-soaked patches on leaves and stems with pale white fungal growth on leaf undersides during cool, humid weather; firm brown rot on green and ripe fruits.',
    general_guidance_en: [
      'Prune and destroy heavily infected lower leaves and affected fruits away from the plot immediately.',
      'Stake tomato plants, clear surrounding weeds for better airflow, and avoid overhead irrigation late in the day.',
      'Clear drainage channels so rainwater does not pool around plant bases.',
    ],
    rain_sensitive: true,
    favourable: { humidity_min: 90, temp_c: [10, 25], rain: 'spreads' },
  },
  {
    disease_id: 'tomato_bacterial_wilt',
    crop_id: 'tomato',
    name: { en: 'Tomato Bacterial Wilt', si: 'තක්කාලි බැක්ටීරියා මැලවීමේ රෝගය', ta: 'தக்காளி பாக்டீரியா வாடல் நோய்' },
    pathogen: 'Bacterium · Ralstonia solanacearum (soil-borne)',
    overview: {
      en: 'Plants wilt suddenly while leaves are still green. The bacteria block the water-carrying tissue inside the stem.',
      si: 'කොළ කොළ පැහැයෙන් තිබියදීම පැළ හදිසියේ මැලවේ. බැක්ටීරියා කඳ තුළ ජලය ගෙන යන පටක අවහිර කරයි.',
      ta: 'இலைகள் பச்சையாக இருக்கும்போதே செடிகள் திடீரென வாடும். பாக்டீரியா தண்டினுள் நீர் கடத்தும் திசுவை அடைக்கும்.',
    },
    cause: {
      en: 'The bacteria live in soil and enter through roots. Warm, wet soil and water flowing between rows spread it; tools and seedlings can carry it too.',
      si: 'බැක්ටීරියා පසෙහි ජීවත් වී මුල් හරහා ඇතුළු වේ. උණුසුම්, තෙත් පස සහ පේළි අතර ගලන ජලය මගින් පැතිරේ; උපකරණ සහ පැළ මගින් ද ගෙන යා හැක.',
      ta: 'பாக்டீரியா மண்ணில் வாழ்ந்து வேர்கள் வழியாக நுழையும். வெப்பமான ஈர மண், வரிசைகளுக்கிடையே ஓடும் நீர் இதைப் பரப்பும்; கருவிகள், நாற்றுகளும் கொண்டு செல்லலாம்.',
    },
    symptoms_en:
      'Sudden wilting of green leaves starting at the upper shoots during warm midday hours without yellowing; brown discoloration inside the lower stem vascular ring when cut.',
    general_guidance_en: [
      'Uproot wilted plants carefully along with surrounding root-zone soil and remove them from the field to stop soil contamination.',
      'Avoid flooding irrigation across rows, as moving soil water spreads bacteria rapidly to healthy plants.',
      'Clean pruning and digging tools after handling infected beds and avoid replanting tomato, potato, chilli, or brinjal in the same bed.',
    ],
    rain_sensitive: false,
    favourable: { temp_c: [25, 35], rain: 'soil_water_spreads' },
  },
  {
    disease_id: 'carrot_leaf_blight',
    crop_id: 'carrot',
    name: { en: 'Carrot Alternaria Leaf Blight', si: 'කැරට් කොළ අංගමාරය', ta: 'கரட் இலை கருகல் நோய்' },
    pathogen: 'Fungus · Alternaria dauci',
    overview: {
      en: 'Dark spots start on older leaves and merge until the foliage collapses, which reduces root size.',
      si: 'පැරණි කොළවල තද පැහැති ලප ඇති වී එකතු වී කොළ කඩා වැටේ; එමගින් අල ප්‍රමාණය අඩු වේ.',
      ta: 'முதிர்ந்த இலைகளில் கருமையான புள்ளிகள் தோன்றி ஒன்றிணைந்து இலைகள் சரியும்; இதனால் கிழங்கின் அளவு குறையும்.',
    },
    cause: {
      en: 'Fungal spores spread by wind and water splash, and survive on crop debris and seed. Long leaf wetness in warm weather favours it.',
      si: 'දිලීර බීජාණු සුළඟ සහ ජල විසිරීම මගින් පැතිරෙන අතර බෝග අපද්‍රව්‍ය සහ බීජ මත ජීවත් වේ. උණුසුම් කාලගුණයේ කොළ දිගු වේලාවක් තෙත්ව තිබීම එයට හිතකර වේ.',
      ta: 'பூஞ்சை வித்துகள் காற்று, நீர்த் தெறிப்பு மூலம் பரவி, பயிர்க் கழிவுகள், விதைகளில் உயிர்வாழும். வெப்பமான காலநிலையில் நீண்ட இலை ஈரம் சாதகமானது.',
    },
    symptoms_en:
      'Small dark brown-to-black spots with yellow halos starting on older outer leaves, merging until foliage turns brittle and collapses, reducing root size.',
    general_guidance_en: [
      'Remove severely blighted outer foliage and clear crop debris completely after harvest.',
      'Maintain raised beds with good drainage and avoid dense seeding that traps humidity in the canopy.',
      'Water at the soil line in the morning rather than overhead watering in the evening.',
    ],
    rain_sensitive: true,
    favourable: { humidity_min: 85, temp_c: [20, 30], rain: 'spreads' },
  },
  {
    disease_id: 'potato_late_blight',
    crop_id: 'potato',
    name: { en: 'Potato Late Blight', si: 'අර්තාපල් පසු අංගමාරය', ta: 'உருளைக்கிழங்கு பின் இலை கருகல் நோய்' },
    pathogen: 'Water mould (oomycete) · Phytophthora infestans',
    overview: {
      en: 'Destroys leaves and stems quickly and can rot the tubers. It is a major risk in misty, cool upcountry areas.',
      si: 'කොළ සහ කඳ ඉක්මනින් විනාශ කරන අතර අල කුණු කළ හැක. මීදුම සහිත, සිසිල් උඩරට ප්‍රදේශවල ප්‍රධාන අවදානමකි.',
      ta: 'இலை, தண்டுகளை வேகமாக அழித்து கிழங்குகளையும் அழுகச் செய்யலாம். மூடுபனி நிறைந்த குளிர்ந்த மலைநாட்டுப் பகுதிகளில் பெரும் அபாயம்.',
    },
    cause: {
      en: 'Spores spread by wind and rain, and rain washes them down onto tubers. Cool, misty, very humid weather favours it.',
      si: 'බීජාණු සුළඟ සහ වැසි මගින් පැතිරෙන අතර වැසි ජලය මගින් අල මතට සෝදා ගෙන යයි. සිසිල්, මීදුම සහිත, ඉතා තෙත් කාලගුණය එයට හිතකර වේ.',
      ta: 'வித்துகள் காற்று, மழை மூலம் பரவும்; மழைநீர் அவற்றைக் கிழங்குகளுக்குக் கழுவிச் செல்லும். குளிர்ந்த, மூடுபனி நிறைந்த, மிக ஈரமான காலநிலை சாதகமானது.',
    },
    symptoms_en:
      'Dark brown-black water-soaked lesions on leaf tips and stems with whitish mold on undersides in misty or rainy weather; reddish-brown granular rot beneath tuber skin.',
    general_guidance_en: [
      'Earth up ridges properly so soil covers developing tubers and blocks spores washed down by rain.',
      'Remove and destroy infected haulms before harvest if canopy blight is severe so tubers are not contaminated.',
      'Always plant DOA-certified disease-free seed tubers and ensure deep furrow drainage on sloping beds.',
    ],
    rain_sensitive: true,
    favourable: { humidity_min: 90, temp_c: [10, 25], rain: 'spreads' },
  },
];

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z඀-෿஀-௿]+/g, ' ').trim();

/** Profile for a backend disease_id, else a name match within the selected crop. */
export function findDiseaseProfile(diseaseId?: string | null, name?: string, cropId?: string): DiseaseProfile | null {
  if (diseaseId) {
    const byId = DISEASE_PROFILES.find((p) => p.disease_id === diseaseId);
    if (byId) return byId;
    if (diseaseId === 'unknown') return null;
  }
  if (!name) return null;
  const text = normalise(name);
  const candidates = DISEASE_PROFILES.filter((p) => !cropId || p.crop_id === cropId);
  return (
    candidates.find((p) =>
      Object.values(p.name).some((n) => {
        const key = normalise(n.replace(/\(.*?\)/g, ''));
        return key.length > 3 && text.includes(key);
      })
    ) ?? null
  );
}

export interface CurrentWeather {
  temp_c: number;
  humidity_pct: number;
  rain_mm_hr: number;
}

export type FactorStatus = 'favourable' | 'less_favourable' | 'no_data';

export interface EnvironmentalFactor {
  factor: 'humidity' | 'temperature' | 'rain';
  status: FactorStatus;
  text: string;
}

const FACTOR_TEXT = {
  en: {
    humidity_min: (now: string, v: number) => `Humidity ${now} — this disease spreads most at ${v}% or higher.`,
    humidity_max: (now: string, v: number) => `Humidity ${now} — its insect carriers multiply in drier air (below ${v}%).`,
    humidity_none: (now: string) => `Humidity ${now} — soil moisture matters more than air humidity for this disease.`,
    temp: (now: string, a: number, b: number) => `Temperature ${now} — favourable range is ${a}–${b}°C.`,
    rain_spreads: (now: string) => `Rain ${now} — rain splash and wet leaves spread this disease and wash off sprays.`,
    rain_vectors: (now: string) => `Rain ${now} — rain usually reduces whiteflies and thrips; hot dry spells raise the risk.`,
    rain_soil: (now: string) => `Rain ${now} — waterlogged soil and runoff between rows carry the bacteria.`,
    no_data: 'no live reading',
  },
  si: {
    humidity_min: (now: string, v: number) => `ආර්ද්‍රතාව ${now} — මෙම රෝගය වැඩිපුරම පැතිරෙන්නේ ${v}% හෝ ඊට වැඩි විටය.`,
    humidity_max: (now: string, v: number) => `ආර්ද්‍රතාව ${now} — රෝගය ගෙන යන කෘමීන් වියළි වාතයේදී (${v}% ට අඩු) වැඩි වේ.`,
    humidity_none: (now: string) => `ආර්ද්‍රතාව ${now} — මෙම රෝගයට වාතයේ ආර්ද්‍රතාවට වඩා පසේ තෙතමනය වැදගත් වේ.`,
    temp: (now: string, a: number, b: number) => `උෂ්ණත්වය ${now} — හිතකර පරාසය ${a}–${b}°C වේ.`,
    rain_spreads: (now: string) => `වර්ෂාව ${now} — වැසි විසිරීම සහ තෙත් කොළ මගින් රෝගය පැතිරෙන අතර ඉසින ද්‍රව්‍ය සේදී යයි.`,
    rain_vectors: (now: string) => `වර්ෂාව ${now} — වැසි සාමාන්‍යයෙන් සුදු මැස්සා සහ තිරිපස් අඩු කරයි; උණුසුම් වියළි කාල අවදානම වැඩි කරයි.`,
    rain_soil: (now: string) => `වර්ෂාව ${now} — ජලයෙන් යට වූ පස සහ පේළි අතර ගලන ජලය බැක්ටීරියා ගෙන යයි.`,
    no_data: 'සජීවී දත්ත නැත',
  },
  ta: {
    humidity_min: (now: string, v: number) => `ஈரப்பதம் ${now} — இந்நோய் ${v}% அல்லது அதற்கு மேல் அதிகம் பரவும்.`,
    humidity_max: (now: string, v: number) => `ஈரப்பதம் ${now} — நோய் பரப்பும் பூச்சிகள் வறண்ட காற்றில் (${v}% க்குக் கீழ்) பெருகும்.`,
    humidity_none: (now: string) => `ஈரப்பதம் ${now} — இந்நோய்க்கு காற்று ஈரப்பதத்தை விட மண் ஈரம் முக்கியம்.`,
    temp: (now: string, a: number, b: number) => `வெப்பநிலை ${now} — சாதகமான வரம்பு ${a}–${b}°C.`,
    rain_spreads: (now: string) => `மழை ${now} — மழைத் தெறிப்பும் ஈர இலைகளும் நோயைப் பரப்பும்; தெளிப்புகளைக் கழுவிவிடும்.`,
    rain_vectors: (now: string) => `மழை ${now} — மழை பொதுவாக வெள்ளை ஈ, இலைப்பேனைக் குறைக்கும்; வெப்பமான வறண்ட காலம் அபாயத்தை உயர்த்தும்.`,
    rain_soil: (now: string) => `மழை ${now} — நீர் தேங்கிய மண்ணும் வரிசைகளுக்கிடையே ஓடும் நீரும் பாக்டீரியாவைக் கொண்டு செல்லும்.`,
    no_data: 'நேரடி அளவீடு இல்லை',
  },
} as const;

/** Deterministic comparison of the current weather with the disease's favourable ranges. */
export function environmentalFactors(
  profile: DiseaseProfile,
  weather: CurrentWeather | null | undefined,
  lang: Lang
): EnvironmentalFactor[] {
  const t = FACTOR_TEXT[lang] ?? FACTOR_TEXT.en;
  const f = profile.favourable;
  const known = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
  const hum = weather && known(weather.humidity_pct) ? weather.humidity_pct : undefined;
  const temp = weather && known(weather.temp_c) ? weather.temp_c : undefined;
  const rain = weather && known(weather.rain_mm_hr) ? weather.rain_mm_hr : undefined;

  let humidity: EnvironmentalFactor;
  const humNow = hum === undefined ? `(${t.no_data})` : `${Math.round(hum)}%`;
  if (f.humidity_min !== undefined) {
    humidity = {
      factor: 'humidity',
      status: hum === undefined ? 'no_data' : hum >= f.humidity_min ? 'favourable' : 'less_favourable',
      text: t.humidity_min(humNow, f.humidity_min),
    };
  } else if (f.humidity_max !== undefined) {
    humidity = {
      factor: 'humidity',
      status: hum === undefined ? 'no_data' : hum < f.humidity_max ? 'favourable' : 'less_favourable',
      text: t.humidity_max(humNow, f.humidity_max),
    };
  } else {
    humidity = { factor: 'humidity', status: 'no_data', text: t.humidity_none(humNow) };
  }

  const [lo, hi] = f.temp_c;
  const temperature: EnvironmentalFactor = {
    factor: 'temperature',
    status: temp === undefined ? 'no_data' : temp >= lo && temp <= hi ? 'favourable' : 'less_favourable',
    text: t.temp(temp === undefined ? `(${t.no_data})` : `${Math.round(temp * 10) / 10}°C`, lo, hi),
  };

  const rainNow = rain === undefined ? `(${t.no_data})` : `${Math.round(rain * 10) / 10} mm/h`;
  const raining = rain !== undefined && rain > 0;
  const rainFactor: EnvironmentalFactor =
    f.rain === 'reduces_vectors'
      ? {
          factor: 'rain',
          status: rain === undefined ? 'no_data' : raining ? 'less_favourable' : 'favourable',
          text: t.rain_vectors(rainNow),
        }
      : {
          factor: 'rain',
          status: rain === undefined ? 'no_data' : raining ? 'favourable' : 'less_favourable',
          text: f.rain === 'spreads' ? t.rain_spreads(rainNow) : t.rain_soil(rainNow),
        };

  return [humidity, temperature, rainFactor];
}
