/**
 * Homepage landscape catalogue. Every photograph is a real Sri Lankan scene from Wikimedia Commons;
 * credits and licences must stay in step with public/scenes/ATTRIBUTION.md.
 * The decorative foreground and weather drawn on top are artwork, not part of the photograph.
 */
import type { LangCode } from '../i18n/translations';

export type Foreground = 'tea' | 'paddy' | 'vegetable' | 'grass' | 'reeds';

export interface LandscapeScene {
  id: string;
  /** null = the illustrated living field rendered entirely on canvas. */
  photo: string | null;
  foreground: Foreground;
  /** CSS object-position so the subject stays framed on narrow screens. */
  focus: string;
  mist: number;
  title: Record<LangCode, string>;
  place: Record<LangCode, string>;
  credit?: { author: string; license: string; url: string };
}

export const SCENES: LandscapeScene[] = [
  {
    id: 'tea-country', photo: 'tea-country', foreground: 'tea', focus: '50% 55%', mist: 0.55,
    title: { en: 'Tea country', si: 'තේ වතුකරය', ta: 'தேயிலை மலைநாடு' },
    place: { en: 'Nuwara Eliya', si: 'නුවරඑළිය', ta: 'நுவரெலியா' },
    credit: { author: 'Bergentroll', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Tea-plantation_Nuwara_Eliya-2567.jpg' },
  },
  {
    id: 'paddy-coconut', photo: 'paddy-coconut', foreground: 'paddy', focus: '55% 50%', mist: 0.12,
    title: { en: 'Paddy and coconut grove', si: 'කුඹුරු සහ පොල් වත්ත', ta: 'நெல் வயலும் தென்னந்தோப்பும்' },
    place: { en: 'Sri Lanka', si: 'ශ්‍රී ලංකාව', ta: 'இலங்கை' },
    credit: { author: 'Sasith Lakshan wickramasinghe', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Sri_Lankan_paddy_fields.jpg' },
  },
  {
    id: 'vegetable-terraces', photo: 'vegetable-terraces', foreground: 'vegetable', focus: '45% 60%', mist: 0.25,
    title: { en: 'Hill-country vegetable plots', si: 'කඳුකර එළවළු වගා බිම්', ta: 'மலைநாட்டு மரக்கறித் தோட்டங்கள்' },
    place: { en: 'Nuwara Eliya region', si: 'නුවරඑළිය ප්‍රදේශය', ta: 'நுவரெலியா பகுதி' },
    credit: { author: 'Dinkum', license: 'CC BY-SA 3.0', url: 'https://commons.wikimedia.org/wiki/File:Cultures_vivri%C3%A8res_r%C3%A9gion_de_Nuwara_Eliya.jpg' },
  },
  {
    id: 'highland-mist', photo: 'highland-mist', foreground: 'grass', focus: '50% 55%', mist: 0.8,
    title: { en: 'Misty highland pasture', si: 'මීදුම් සහිත කඳුකර තණබිම', ta: 'பனிமூடிய மலைப் புல்வெளி' },
    place: { en: 'Ambewela', si: 'අඹේවෙල', ta: 'அம்பேவெல' },
    credit: { author: 'Nerun Kalpajith', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Falling_Green_Mountain.jpg' },
  },
  {
    id: 'paddy-maize', photo: 'paddy-maize', foreground: 'paddy', focus: '55% 50%', mist: 0.1,
    title: { en: 'Rice and maize fields', si: 'වී සහ බඩ ඉරිඟු වගාව', ta: 'நெல், சோள வயல்கள்' },
    place: { en: 'Sri Lanka', si: 'ශ්‍රී ලංකාව', ta: 'இலங்கை' },
    credit: { author: 'Rod Waddington', license: 'CC BY-SA 2.0', url: 'https://commons.wikimedia.org/wiki/File:Corn_and_Rice_Fields,_Sri_Lanka_(in_explore)_-_Flickr_-_Rod_Waddington.jpg' },
  },
  {
    id: 'reservoir', photo: 'reservoir', foreground: 'reeds', focus: '50% 55%', mist: 0.3,
    title: { en: 'Nachchaduwa reservoir', si: 'නච්චාදූව වැව', ta: 'நாச்சதுவ குளம்' },
    place: { en: 'Anuradhapura', si: 'අනුරාධපුරය', ta: 'அநுராதபுரம்' },
    credit: { author: 'Shashika adithya', license: 'CC BY-SA 4.0', url: 'https://commons.wikimedia.org/wiki/File:Nachchaduwa_wewa_(Nachchaduwa_Tank).jpg' },
  },
  {
    id: 'living-field', photo: null, foreground: 'paddy', focus: '50% 50%', mist: 0,
    title: { en: 'Living field (illustration)', si: 'සජීවී කුඹුර (චිත්‍රණය)', ta: 'உயிரோட்ட வயல் (சித்திரம்)' },
    place: { en: 'Wind, rain and daylight', si: 'සුළඟ, වැස්ස, දිවා එළිය', ta: 'காற்று, மழை, பகலொளி' },
  },
];

export const photoSrc = (name: string, width: 828 | 1600) => `/scenes/${name}-${width}.webp`;
