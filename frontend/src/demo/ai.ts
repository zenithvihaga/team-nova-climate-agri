/**
 * Curated, clearly-labelled SIMULATED AI responses. No Gemini or Vertex AI request is made.
 * A diagnosis is returned only for the exact bundled sample photograph; any other image
 * gets an honest "not available in this demonstration" answer.
 */
import { findDSDivision } from './data/geography';
import { sha256Hex } from './identity';

export type Lang = 'en' | 'si' | 'ta';

const SAMPLE_LEAF_SHA256 = '739f4c4865ea8705305c670fe8173880859469094f4159ddbc8c7bd60709c507';
const SAMPLE_SOIL_SHA256 = 'bea6c731ae11f065187111f229588aa6c2778a1470d7767a58820ea309d22769';

const SOURCE = { source_mode: 'SIMULATED_DEMO' as const, model: 'curated demonstration response' };

async function hashBase64(base64: string): Promise<string> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return sha256Hex(bytes.buffer);
}

const PLANT = {
  en: {
    possible_condition: 'Possible paddy blast (sample photograph)',
    visible_symptoms: ['Spindle or diamond-shaped lesions', 'Grey centres with dark brown borders', 'Yellow halo around larger lesions'],
    alternative_possibilities: ['Brown spot', 'Other fungal or nutrient-related spotting'],
    uncertainty_note: 'This is a curated demonstration answer for the bundled sample photo, not a confirmed diagnosis.',
    recommended_next_steps: ['Inspect neighbouring plants for similar lesions', 'Avoid extra nitrogen until an officer has checked', 'Show the leaf to your Agriculture Instructor before any treatment'],
    rain_treatment_note: 'Do not spray before rain. This demonstration gives no chemical names or doses.',
    specialist_referral: 'Confirm with your local Agriculture Instructor or the Department of Agriculture helpline 1920.',
  },
  si: {
    possible_condition: 'වී කොළ පාළු රෝගය (Paddy blast) විය හැක — නියැදි ඡායාරූපය',
    visible_symptoms: ['දියමන්ති හැඩැති ලප', 'අළු පැහැති මැද සහ තද දුඹුරු දාර', 'විශාල ලප වටා කහ වළල්ලක්'],
    alternative_possibilities: ['දුඹුරු ලප රෝගය', 'වෙනත් දිලීර හෝ පෝෂණ ඌනතා ලප'],
    uncertainty_note: 'මෙය නියැදි ඡායාරූපය සඳහා පෙර සකස් කළ ආදර්ශන පිළිතුරකි; තහවුරු කළ රෝග විනිශ්චයක් නොවේ.',
    recommended_next_steps: ['අසල පැළවල සමාන ලප තිබේදැයි බලන්න', 'නිලධාරියෙකු පරීක්ෂා කරන තුරු අමතර නයිට්‍රජන් පොහොර නොයොදන්න', 'ප්‍රතිකාරයට පෙර කෘෂිකර්ම උපදේශකට කොළය පෙන්වන්න'],
    rain_treatment_note: 'වැස්සට පෙර ඉසීම් නොකරන්න. මෙම ආදර්ශනය රසායන නම් හෝ මාත්‍රා ලබා නොදේ.',
    specialist_referral: 'ප්‍රාදේශීය කෘෂිකර්ම උපදේශක හෝ 1920 උපකාරක අංකයෙන් තහවුරු කරගන්න.',
  },
  ta: {
    possible_condition: 'நெல் குலைநோய் (Paddy blast) ஆக இருக்கலாம் — மாதிரிப் புகைப்படம்',
    visible_symptoms: ['கண் வடிவப் புள்ளிகள்', 'சாம்பல் நடுப்பகுதியும் கரும்பழுப்பு விளிம்பும்', 'பெரிய புள்ளிகளைச் சுற்றி மஞ்சள் வளையம்'],
    alternative_possibilities: ['பழுப்புப் புள்ளி நோய்', 'பிற பூஞ்சை அல்லது ஊட்டச்சத்துப் புள்ளிகள்'],
    uncertainty_note: 'இது மாதிரிப் புகைப்படத்திற்கான முன்தயாரிக்கப்பட்ட செயல்விளக்கப் பதில்; உறுதிப்படுத்தப்பட்ட நோயறிதல் அல்ல.',
    recommended_next_steps: ['அருகிலுள்ள செடிகளையும் பாருங்கள்', 'அதிகாரி பார்க்கும் வரை கூடுதல் தழைச்சத்து இட வேண்டாம்', 'சிகிச்சைக்கு முன் விவசாய போதனாசிரியரிடம் இலையைக் காட்டுங்கள்'],
    rain_treatment_note: 'மழைக்கு முன் தெளிக்க வேண்டாம். இச்செயல்விளக்கம் இரசாயனப் பெயர்களோ அளவுகளோ தராது.',
    specialist_referral: 'உள்ளூர் விவசாய போதனாசிரியர் அல்லது 1920 உதவி எண் மூலம் உறுதிப்படுத்தவும்.',
  },
};

const PLANT_UNAVAILABLE = {
  en: ['No diagnosis available for this photograph', 'This offline demonstration can only answer for the bundled sample leaf. Your photo was not analysed and nothing was uploaded.', 'Load the sample leaf to see the workflow, or ask your Agriculture Instructor about this plant.'],
  si: ['මෙම ඡායාරූපයට රෝග විනිශ්චයක් නොමැත', 'මෙම offline ආදර්ශනයට පිළිතුරු දිය හැක්කේ නියැදි කොළයට පමණි. ඔබේ ඡායාරූපය විශ්ලේෂණය කළේ නැත; කිසිවක් upload වූයේ නැත.', 'ක්‍රියාවලිය බැලීමට නියැදි කොළය තෝරන්න, හෝ කෘෂිකර්ම උපදේශකගෙන් විමසන්න.'],
  ta: ['இப்புகைப்படத்திற்கு நோயறிதல் இல்லை', 'இந்த இணையமில்லா செயல்விளக்கம் மாதிரி இலைக்கு மட்டுமே பதிலளிக்கும். உங்கள் படம் பகுப்பாய்வு செய்யப்படவில்லை; எதுவும் பதிவேற்றப்படவில்லை.', 'செயல்முறையைக் காண மாதிரி இலையைத் தேர்ந்தெடுக்கவும் அல்லது விவசாய போதனாசிரியரிடம் கேட்கவும்.'],
};

export async function plantDoctor(imageBase64: string, lang: Lang) {
  if ((await hashBase64(imageBase64)) === SAMPLE_LEAF_SHA256) {
    return { ...SOURCE, disease_id: 'paddy_blast', ...PLANT[lang] };
  }
  const [title, note, next] = PLANT_UNAVAILABLE[lang];
  return {
    ...SOURCE,
    disease_id: 'unknown',
    possible_condition: title,
    visible_symptoms: [],
    alternative_possibilities: [],
    uncertainty_note: note,
    recommended_next_steps: [next],
    rain_treatment_note: '—',
    specialist_referral: '1920',
  };
}

const SOIL = {
  en: {
    visible_characteristics: ['Dark brown surface with crumbly clumps', 'Visible organic fragments', 'Surface appears moist'],
    suitable_crop_suggestions: ['Carrot (cool upcountry sites)', 'Potato (cool upcountry sites)'],
    preparation_guidance: ['Check drainage before planting', 'Add well-decomposed organic matter as advised locally'],
    important_uncertainties: 'Curated sample answer. A photograph cannot measure pH, nutrients, salinity or soil life, and cannot confirm the location.',
    soil_testing_recommendation: 'Get a Department of Agriculture soil test before investing in seed or fertilizer.',
  },
  si: {
    visible_characteristics: ['කැටි ගැසුණු තද දුඹුරු මතුපිට පස', 'කාබනික කොටස් පෙනේ', 'මතුපිට තෙත් බවක් පෙනේ'],
    suitable_crop_suggestions: ['කැරට් (සිසිල් කඳුකර ප්‍රදේශ)', 'අර්තාපල් (සිසිල් කඳුකර ප්‍රදේශ)'],
    preparation_guidance: ['වගාවට පෙර ජල බැසයාම පරීක්ෂා කරන්න', 'ප්‍රාදේශීය උපදෙස් අනුව හොඳින් දිරාපත් කාබනික ද්‍රව්‍ය එක් කරන්න'],
    important_uncertainties: 'පෙර සකස් කළ නියැදි පිළිතුරකි. ඡායාරූපයකින් pH, පෝෂක, ලවණතාව හෝ ස්ථානය මැනිය නොහැක.',
    soil_testing_recommendation: 'බීජ හෝ පොහොර සඳහා වියදම් කිරීමට පෙර කෘෂිකර්ම දෙපාර්තමේන්තුවේ පස් පරීක්ෂාවක් කරවන්න.',
  },
  ta: {
    visible_characteristics: ['உதிரியான கரும்பழுப்பு மேற்பரப்பு', 'கரிமத் துகள்கள் தெரிகின்றன', 'மேற்பரப்பு ஈரமாகத் தெரிகிறது'],
    suitable_crop_suggestions: ['கேரட் (குளிர்ந்த மலைப்பகுதி)', 'உருளைக்கிழங்கு (குளிர்ந்த மலைப்பகுதி)'],
    preparation_guidance: ['நடுவதற்கு முன் வடிகாலைச் சரிபார்க்கவும்', 'உள்ளூர் ஆலோசனைப்படி நன்கு மக்கிய கரிமப் பொருள் சேர்க்கவும்'],
    important_uncertainties: 'முன்தயாரிக்கப்பட்ட மாதிரிப் பதில். புகைப்படத்தால் pH, ஊட்டச்சத்து, உவர்தன்மை அல்லது இடத்தை அளவிட முடியாது.',
    soil_testing_recommendation: 'விதை அல்லது உரத்தில் செலவிடும் முன் விவசாயத் திணைக்கள மண் பரிசோதனை செய்யுங்கள்.',
  },
};

export async function soilVision(imageBase64: string, lang: Lang) {
  if ((await hashBase64(imageBase64)) === SAMPLE_SOIL_SHA256) {
    return { ...SOURCE, ...SOIL[lang] };
  }
  const [, note, next] = PLANT_UNAVAILABLE[lang];
  return {
    ...SOURCE,
    visible_characteristics: [],
    suitable_crop_suggestions: [],
    preparation_guidance: [next],
    important_uncertainties: note,
    soil_testing_recommendation: SOIL[lang].soil_testing_recommendation,
  };
}

const CROP_NOTES: Record<string, Record<Lang, string>> = {
  banana: {
    en: 'Banana is a perennial fruit crop grown widely in home gardens. It needs deep, well-drained soil, steady moisture and shelter from strong wind.',
    si: 'කෙසෙල් ගෙවතුවල බහුලව වගා කරන බහුවාර්ෂික පලතුරු බෝගයකි. ගැඹුරු, ජලය බැසයන පසක්, නිරන්තර තෙතමනය සහ තද සුළඟින් ආරක්ෂාව අවශ්‍යයි.',
    ta: 'வாழை வீட்டுத்தோட்டங்களில் பரவலாக வளர்க்கப்படும் பல்லாண்டுப் பயிர். ஆழமான வடிகால் மண், சீரான ஈரம், பலத்த காற்றிலிருந்து பாதுகாப்பு தேவை.',
  },
  cinnamon: {
    en: 'Cinnamon is a long-established Sri Lankan spice crop, mainly associated with the wet low country. It prefers free-draining soil and regular pruning.',
    si: 'කුරුඳු ශ්‍රී ලංකාවේ දිගු ඉතිහාසයක් ඇති කුළුබඩු බෝගයකි; ප්‍රධාන වශයෙන් තෙත් පහතරට වැවේ. ජලය බැසයන පසක් සහ නිතිපතා කප්පාදුව අවශ්‍යයි.',
    ta: 'கறுவா இலங்கையின் நீண்டகால வாசனைப் பயிர்; முக்கியமாக ஈரவலயத் தாழ்நிலத்தில் வளர்கிறது. வடிகால் மண்ணும் ஒழுங்கான கத்தரிப்பும் தேவை.',
  },
  maize: {
    en: 'Maize is a seasonal field crop commonly grown in dry and intermediate zones, particularly in the Maha season. It does not tolerate waterlogging.',
    si: 'බඩ ඉරිඟු වියළි සහ අතරමැදි කලාපවල, විශේෂයෙන් මහ කන්නයේ වැවෙන බෝගයකි. ජලය රැඳීම දරා නොගනී.',
    ta: 'சோளம் உலர் மற்றும் இடைவலயங்களில், குறிப்பாக மகா பருவத்தில் பயிரிடப்படுகிறது. நீர் தேங்குவதைத் தாங்காது.',
  },
};

const EXPLORER_FOOT = {
  en: ' SIMULATED guidance with no live search; confirm local suitability with your Agriculture Instructor.',
  si: ' මෙය සජීවී සෙවුමක් නොමැති ආදර්ශන (SIMULATED) උපදෙසකි; ප්‍රාදේශීය යෝග්‍යතාව කෘෂිකර්ම උපදේශකගෙන් තහවුරු කරගන්න.',
  ta: ' இது நேரடித் தேடலற்ற செயல்விளக்க (SIMULATED) வழிகாட்டல்; உள்ளூர் பொருத்தத்தை விவசாய போதனாசிரியரிடம் உறுதிப்படுத்தவும்.',
};

export function cropExplorer(query: string, lang: Lang) {
  const key = query.trim().toLowerCase();
  const note = CROP_NOTES[key];
  const missing = {
    en: `No curated guide for "${query}" in this offline demonstration. Try banana, cinnamon or maize, or browse the five pilot crops.`,
    si: `මෙම offline ආදර්ශනයේ "${query}" සඳහා මාර්ගෝපදේශයක් නොමැත. banana, cinnamon හෝ maize උත්සාහ කරන්න, නැතහොත් නියමු බෝග පහ බලන්න.`,
    ta: `இந்த செயல்விளக்கத்தில் "${query}" க்கு வழிகாட்டி இல்லை. banana, cinnamon அல்லது maize முயற்சிக்கவும்.`,
  };
  return { ...SOURCE, summary: note ? note[lang] + EXPLORER_FOOT[lang] : missing[lang], citations: [] };
}

const ASSISTANT = {
  en: {
    spray: 'Before any spraying: check that no rain is expected, wind is calm, and the problem has been identified. Ask your Agriculture Instructor which treatment is approved — this demo gives no doses.',
    water: 'Check soil moisture by hand before irrigating. If the soil is wet below the surface, skipping a cycle saves water and pumping energy.',
    flood: 'If flooding threatens: protect people first, move inputs to raised storage, never wade through fast water, and call the Disaster Management Centre on 117.',
    pest: 'Photograph the affected leaf close-up in daylight, use Plant Doctor, and show it to your Agriculture Instructor before treating.',
    other: 'I can only answer a few sample topics offline: spraying, watering, flood safety and pests. Live Google AI answers are not connected in this demonstration.',
  },
  si: {
    spray: 'ඉසීමට පෙර: වැස්සක් නැති බවත්, සුළඟ සන්සුන් බවත්, ගැටලුව හඳුනාගෙන ඇති බවත් බලන්න. අනුමත ප්‍රතිකාරය කෘෂිකර්ම උපදේශකගෙන් විමසන්න — මෙම ආදර්ශනය මාත්‍රා ලබා නොදේ.',
    water: 'ජලය දීමට පෙර අතින් පසේ තෙතමනය බලන්න. යට පස තෙත් නම් එක් වාරයක් මඟහැරීමෙන් ජලය සහ විදුලිය ඉතිරි වේ.',
    flood: 'ගංවතුර අවදානමක් නම්: පළමුව මිනිසුන් ආරක්ෂා කරන්න, යෙදවුම් උස් තැනකට ගෙන යන්න, වේගවත් ජලයට නොබසින්න, 117 අමතන්න.',
    pest: 'දිවා එළියේ ආසාදිත කොළයේ සමීප ඡායාරූපයක් ගෙන Plant Doctor භාවිතා කර, ප්‍රතිකාරයට පෙර කෘෂිකර්ම උපදේශකට පෙන්වන්න.',
    other: 'මට offline පිළිතුරු දිය හැක්කේ නියැදි මාතෘකා කිහිපයකට පමණි: ඉසීම, ජලය දීම, ගංවතුර ආරක්ෂාව සහ පළිබෝධ. මෙම ආදර්ශනයේ සජීවී Google AI සම්බන්ධ කර නැත.',
  },
  ta: {
    spray: 'தெளிப்பதற்கு முன்: மழை இல்லை, காற்று அமைதி, பிரச்சினை அடையாளம் காணப்பட்டது என்பதைப் பாருங்கள். அங்கீகரிக்கப்பட்ட சிகிச்சையை விவசாய போதனாசிரியரிடம் கேளுங்கள்.',
    water: 'நீர் பாய்ச்சுவதற்கு முன் மண் ஈரத்தைக் கையால் பாருங்கள். அடிமண் ஈரமாக இருந்தால் ஒருமுறை தவிர்த்தால் நீரும் மின்சாரமும் மிச்சம்.',
    flood: 'வெள்ள அபாயம் என்றால்: முதலில் மனிதர்களைப் பாதுகாக்கவும், உள்ளீடுகளை உயரத்தில் வைக்கவும், வேகமான நீரில் இறங்க வேண்டாம், 117 ஐ அழைக்கவும்.',
    pest: 'பகல் வெளிச்சத்தில் பாதிக்கப்பட்ட இலையைப் படம் எடுத்து Plant Doctor பயன்படுத்தி, சிகிச்சைக்கு முன் போதனாசிரியரிடம் காட்டுங்கள்.',
    other: 'இணையமில்லாமல் சில மாதிரித் தலைப்புகளுக்கே பதிலளிக்க முடியும்: தெளிப்பு, நீர்ப்பாசனம், வெள்ளப் பாதுகாப்பு, பூச்சிகள்.',
  },
};

export function assistant(message: string, lang: Lang) {
  const text = message.toLowerCase();
  const topic = /spray|chemical|ඉසි|ඉසී|தெளி/.test(text)
    ? 'spray'
    : /water|irrigat|ජලය|වතුර දීම|நீர்/.test(text)
    ? /flood|ගංවතුර|வெள்ள/.test(text) ? 'flood' : 'water'
    : /flood|storm|disaster|ගංවතුර|වැසි|வெள்ள|புயல்/.test(text)
    ? 'flood'
    : /pest|disease|leaf|රෝග|පළිබෝධ|කොළ|நோய்|பூச்சி|இலை/.test(text)
    ? 'pest'
    : 'other';
  return { ...SOURCE, reply: ASSISTANT[lang][topic] };
}

export function officerBrief(
  dsId: string,
  figures: { farmers: number; plots: number; acres: number; pending: number; sos: number },
  lang: Lang
) {
  const name = findDSDivision(dsId)?.name ?? dsId;
  const f = figures;
  const summary = {
    en: `SIMULATED briefing for ${name} DS.\n\nRegistered demonstration records: ${f.farmers} farmers, ${f.plots} plots, ${f.acres} acres.\n\nAwaiting review: ${f.pending} damage reports, of which ${f.sos} are SOS. Review SOS reports first. This summary uses only the figures on this dashboard.`,
    si: `${name} ප්‍රා.ලේ. කොට්ඨාසය සඳහා ආදර්ශන (SIMULATED) සාරාංශය.\n\nලියාපදිංචි ආදර්ශන වාර්තා: ගොවීන් ${f.farmers}, වගා බිම් ${f.plots}, අක්කර ${f.acres}.\n\nසමාලෝචනයට ඇති හානි වාර්තා ${f.pending}, ඉන් SOS ${f.sos}. SOS වාර්තා පළමුව බලන්න.`,
    ta: `${name} பிரதேச செயலகப் பிரிவுக்கான செயல்விளக்க (SIMULATED) சுருக்கம்.\n\nபதிவுகள்: விவசாயிகள் ${f.farmers}, நிலங்கள் ${f.plots}, ஏக்கர் ${f.acres}.\n\nமதிப்பாய்வுக்கு ${f.pending} அறிக்கைகள், அதில் SOS ${f.sos}. SOS ஐ முதலில் பார்க்கவும்.`,
  };
  return { ...SOURCE, summary: summary[lang] };
}
