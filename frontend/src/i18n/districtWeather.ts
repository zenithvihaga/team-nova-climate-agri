import type { ClimateZone, NoteKey, SkyCondition } from '../lib/districtWeather';
import type { LangCode } from './translations';

/**
 * District weather widget copy (English, Sinhala, Tamil).
 * Sinhala and Tamil wording should still be reviewed by native speakers on the team.
 */
export interface DistrictWeatherCopy {
  region: string;
  choose: string;
  previous: string;
  next: string;
  pause: string;
  play: string;
  hours: string;
  now: string;
  high: string;
  low: string;
  humidity: string;
  wind: string;
  rain: string;
  loading: string;
  conditions: Record<SkyCondition, string>;
  /** Night wording where the daytime label would be wrong ("Sunny" at 22:00). */
  clearNight: string;
  notes: Record<NoteKey, (time: string) => string>;
  zones: Record<ClimateZone, string>;
  source: {
    live: string;
    cached: string;
    saved: string;
    demo: string;
    typical: string;
    viaDs: (name: string) => string;
    updated: (time: string) => string;
    liveHint: string;
    savedHint: string;
    profileHint: string;
  };
}

export const DISTRICT_WEATHER_COPY: Record<LangCode, DistrictWeatherCopy> = {
  en: {
    region: 'Sri Lanka district weather',
    choose: 'Choose district',
    previous: 'Previous district',
    next: 'Next district',
    pause: 'Pause district rotation',
    play: 'Play district rotation',
    hours: 'Next hours',
    now: 'Now',
    high: 'High',
    low: 'Low',
    humidity: 'Humidity',
    wind: 'Wind',
    rain: 'Rain',
    loading: 'Loading forecast…',
    conditions: {
      clear: 'Sunny',
      partly: 'Partly cloudy',
      cloudy: 'Cloudy',
      rain: 'Showers',
      storm: 'Thunderstorms',
      breezy: 'Breezy',
      mist: 'Misty',
    },
    clearNight: 'Clear',
    notes: {
      sunnyAllDay: () => 'Expected sunny all day',
      clearTonight: () => 'Clear skies through the night',
      sunAndCloud: () => 'Sun and cloud, staying dry',
      cloudyDry: () => 'Mostly cloudy, staying dry',
      cloudyTonight: () => 'Cloudy night, staying dry',
      breezyDry: () => 'Breezy and dry',
      showersAt: (t) => `Showers likely around ${t}`,
      stormAt: (t) => `Thunderstorms possible around ${t}`,
      stormNow: () => 'Thunderstorms in the area now',
      clearingBy: (t) => `Rain easing by ${t}`,
      rainContinuing: () => 'Wet spell continuing',
      mistClearing: (t) => `Misty start, clearing by ${t}`,
      mistLingering: () => 'Mist lingering in the hills',
    },
    zones: { wet: 'Wet zone', dry: 'Dry zone', intermediate: 'Intermediate zone', hill: 'Hill country' },
    source: {
      live: 'Live forecast',
      cached: 'Recent forecast',
      saved: 'Saved forecast',
      demo: 'Demo profile',
      typical: 'Typical conditions',
      viaDs: (name) => `${name} DS division`,
      updated: (t) => `updated ${t}`,
      liveHint: 'Open-Meteo forecast through the Team Nova backend for this pilot DS division.',
      savedHint: 'Forecast stored by the Team Nova backend, shown while the live weather service is unreachable.',
      profileHint: "Illustrative profile from this district's typical seasonal climate, not a live forecast.",
    },
  },
  si: {
    region: 'ශ්‍රී ලංකා දිස්ත්‍රික් කාලගුණය',
    choose: 'දිස්ත්‍රික්කය තෝරන්න',
    previous: 'පෙර දිස්ත්‍රික්කය',
    next: 'ඊළඟ දිස්ත්‍රික්කය',
    pause: 'දිස්ත්‍රික් මාරුව නවත්වන්න',
    play: 'දිස්ත්‍රික් මාරුව අරඹන්න',
    hours: 'ඉදිරි පැය',
    now: 'දැන්',
    high: 'උපරිම',
    low: 'අවම',
    humidity: 'ආර්ද්‍රතාව',
    wind: 'සුළඟ',
    rain: 'වැසි',
    loading: 'අනාවැකිය පූරණය වෙමින්…',
    conditions: {
      clear: 'අව්ව සහිතයි',
      partly: 'අර්ධ වශයෙන් වලාකුළු',
      cloudy: 'වලාකුළු සහිතයි',
      rain: 'වැසි',
      storm: 'ගිගුරුම් සහිත වැසි',
      breezy: 'සුළං සහිතයි',
      mist: 'මීදුම් සහිතයි',
    },
    clearNight: 'පැහැදිලි අහස',
    notes: {
      sunnyAllDay: () => 'දවස පුරා අව්ව සහිත කාලගුණයක් අපේක්ෂිතයි',
      clearTonight: () => 'රාත්‍රිය පුරා පැහැදිලි අහසක්',
      sunAndCloud: () => 'අව්ව සහ වලාකුළු, වැසි නැත',
      cloudyDry: () => 'බොහෝ දුරට වලාකුළු සහිතයි, වැසි නැත',
      cloudyTonight: () => 'වලාකුළු සහිත රාත්‍රියක්, වැසි නැත',
      breezyDry: () => 'සුළං සහිත, වියළි කාලගුණයක්',
      showersAt: (t) => `${t} පමණ වන විට වැසි ඇති විය හැකියි`,
      stormAt: (t) => `${t} පමණ වන විට ගිගුරුම් සහිත වැසි ඇති විය හැකියි`,
      stormNow: () => 'මේ වන විට ප්‍රදේශයේ ගිගුරුම් සහිත වැසි',
      clearingBy: (t) => `${t} වන විට වැසි අඩු වේ`,
      rainContinuing: () => 'වැසි සහිත කාලගුණය දිගටම පවතී',
      mistClearing: (t) => `මීදුම සහිත උදෑසනක්, ${t} වන විට පහව යයි`,
      mistLingering: () => 'කඳුකරයේ මීදුම තවදුරටත් පවතී',
    },
    zones: { wet: 'තෙත් කලාපය', dry: 'වියළි කලාපය', intermediate: 'අතරමැදි කලාපය', hill: 'කඳුකරය' },
    source: {
      live: 'සජීවී අනාවැකිය',
      cached: 'මෑත අනාවැකිය',
      saved: 'සුරැකි අනාවැකිය',
      demo: 'ආදර්ශන පැතිකඩ',
      typical: 'සාමාන්‍ය තත්ත්වය',
      viaDs: (name) => `${name} ප්‍රාදේශීය ලේකම් කොට්ඨාසය`,
      updated: (t) => `${t} ට යාවත්කාලීන කළා`,
      liveHint: 'මෙම නියමු ප්‍රාදේශීය ලේකම් කොට්ඨාසය සඳහා Team Nova backend හරහා ලැබෙන Open-Meteo අනාවැකිය.',
      savedHint: 'සජීවී කාලගුණ සේවාවට සම්බන්ධ විය නොහැකි අතරතුර පෙන්වන, Team Nova backend හි සුරැකි අනාවැකිය.',
      profileHint: 'මෙම දිස්ත්‍රික්කයේ සාමාන්‍ය සෘතුමය දේශගුණය මත පදනම් වූ නිදර්ශනයකි; සජීවී අනාවැකියක් නොවේ.',
    },
  },
  ta: {
    region: 'இலங்கை மாவட்ட வானிலை',
    choose: 'மாவட்டத்தைத் தேர்வுசெய்',
    previous: 'முந்தைய மாவட்டம்',
    next: 'அடுத்த மாவட்டம்',
    pause: 'மாவட்டச் சுழற்சியை நிறுத்து',
    play: 'மாவட்டச் சுழற்சியை இயக்கு',
    hours: 'அடுத்த மணிநேரங்கள்',
    now: 'இப்போது',
    high: 'அதிகபட்சம்',
    low: 'குறைந்தபட்சம்',
    humidity: 'ஈரப்பதம்',
    wind: 'காற்று',
    rain: 'மழை',
    loading: 'முன்னறிவிப்பு ஏற்றப்படுகிறது…',
    conditions: {
      clear: 'வெயில்',
      partly: 'ஓரளவு மேகமூட்டம்',
      cloudy: 'மேகமூட்டம்',
      rain: 'மழை',
      storm: 'இடியுடன் கூடிய மழை',
      breezy: 'காற்று வீசும்',
      mist: 'பனிமூட்டம்',
    },
    clearNight: 'தெளிவான வானம்',
    notes: {
      sunnyAllDay: () => 'நாள் முழுவதும் வெயில் எதிர்பார்க்கப்படுகிறது',
      clearTonight: () => 'இரவு முழுவதும் தெளிவான வானம்',
      sunAndCloud: () => 'வெயிலும் மேகமும், மழை இல்லை',
      cloudyDry: () => 'பெரும்பாலும் மேகமூட்டம், மழை இல்லை',
      cloudyTonight: () => 'மேகமூட்டமான இரவு, மழை இல்லை',
      breezyDry: () => 'காற்று வீசும், வறண்ட வானிலை',
      showersAt: (t) => `${t} அளவில் மழை பெய்யக்கூடும்`,
      stormAt: (t) => `${t} அளவில் இடியுடன் மழை பெய்யக்கூடும்`,
      stormNow: () => 'இப்பகுதியில் தற்போது இடியுடன் மழை',
      clearingBy: (t) => `${t} அளவில் மழை குறையும்`,
      rainContinuing: () => 'மழை தொடரும்',
      mistClearing: (t) => `காலையில் பனிமூட்டம், ${t} அளவில் விலகும்`,
      mistLingering: () => 'மலைப்பகுதியில் பனிமூட்டம் நீடிக்கும்',
    },
    zones: { wet: 'ஈர வலயம்', dry: 'உலர் வலயம்', intermediate: 'இடைநிலை வலயம்', hill: 'மலைநாடு' },
    source: {
      live: 'நேரடி முன்னறிவிப்பு',
      cached: 'சமீபத்திய முன்னறிவிப்பு',
      saved: 'சேமித்த முன்னறிவிப்பு',
      demo: 'மாதிரி விவரம்',
      typical: 'வழக்கமான நிலை',
      viaDs: (name) => `${name} பிரதேச செயலகப் பிரிவு`,
      updated: (t) => `${t} புதுப்பிக்கப்பட்டது`,
      liveHint: 'இந்த முன்னோடிப் பிரிவுக்கு Team Nova backend வழியாகப் பெறப்படும் Open-Meteo முன்னறிவிப்பு.',
      savedHint: 'நேரடி வானிலைச் சேவையை அணுக முடியாத போது காட்டப்படும், Team Nova backend சேமித்த முன்னறிவிப்பு.',
      profileHint: 'இந்த மாவட்டத்தின் வழக்கமான பருவகாலக் காலநிலையை அடிப்படையாகக் கொண்ட மாதிரி; நேரடி முன்னறிவிப்பு அல்ல.',
    },
  },
};
