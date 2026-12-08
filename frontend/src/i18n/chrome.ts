/** Header, landscape toolbar, weather card and heritage copy. Provisional Sinhala/Tamil: needs native review. */
import type { LangCode } from './translations';

export const CHROME = {
  en: {
    menus: {
      platform: { label: 'Platform', intro: 'One platform, two sides of the field' },
      about: { label: 'About', intro: 'Why Team Nova is building this' },
      explore: { label: 'Explore', intro: 'The land and the technology behind it' },
    },
    items: {
      farmer: ['Farmer Portal', 'Farm, weather, tasks and protection'],
      officer: ['Officer Portal', 'Jurisdiction view, triage and SMS dry run'],
      capabilities: ['Product capabilities', 'What each side can do'],
      ai: ['AI demonstrations', 'Simulated Google AI workflows'],
      purpose: ['Our Purpose', 'The problem and who it affects'],
      direction: ['Goal, Vision and Mission', 'Where we are heading'],
      team: ['Team Nova', 'How the team approaches the work'],
      history: ['Project journey', 'How the idea developed'],
      heritage: ['Sri Lankan landscapes', 'Tea, paddy, vegetables and tanks'],
      climate: ['Climate resilience', 'See weather change the field'],
      technology: ['Technology', 'The connected workflow'],
      crops: ['Crop Explorer', 'Five pilot crops'],
    },
    menu: 'Menu', closeMenu: 'Close menu', home: 'Team Nova home',
    toolbar: { previous: 'Previous landscape', next: 'Next landscape', play: 'Play landscapes', pause: 'Pause landscapes', choose: 'Choose landscape', environment: 'Environment', close: 'Close environment controls', crop: 'Crop', season: 'Season', weather: 'Weather', time: 'Time of day', growth: 'Growth stage', motion: 'Motion', auto: 'Return to automatic', automatic: 'Automatic (Sri Lanka time)', manual: 'Manual preview', note: 'Visual simulation only. Farm records, weather values and alerts do not change.', photo: 'Photo', art: 'Foreground plants and weather are illustrations.' },
    weather: ['Clear', 'Sunny', 'Partly cloudy', 'Overcast', 'Windy', 'Light rain', 'Heavy rain', 'Thunderstorm'],
    times: ['Dawn', 'Morning', 'Midday', 'Afternoon', 'Evening', 'Dusk', 'Night'],
    crops: ['Paddy', 'Chilli', 'Tomato', 'Carrot', 'Potato'],
    growth: ['Seedling', 'Vegetative', 'Mature'],
    motion: ['Cinematic', 'Balanced', 'Reduced'],
    forecast: { demo: 'DEMO SNAPSHOT', simulated: 'SIMULATED', rain: 'Rain', wind: 'Wind', next: 'Next hours', source: 'Offline demonstration data — not a live forecast', unavailable: 'Demonstration weather is unavailable.', loading: 'Loading demonstration readings…' },
    heritage: { title: 'Sri Lankan agricultural landscapes', body: 'The places and ways of farming this platform is being designed around. Photographs are openly licensed; select one to see it full screen.', view: 'Show this landscape', credits: 'Photo credits' },
  },
  si: {
    menus: {
      platform: { label: 'වේදිකාව', intro: 'එක් වේදිකාවක්, කුඹුරේ දෙපැත්ත' },
      about: { label: 'අපි ගැන', intro: 'Team Nova මෙය ගොඩනඟන්නේ ඇයි' },
      explore: { label: 'ගවේෂණය', intro: 'බිම සහ ඒ පිටුපස තාක්ෂණය' },
    },
    items: {
      farmer: ['ගොවි පිවිසුම', 'ගොවිපළ, කාලගුණය, කාර්යයන් සහ ආරක්ෂාව'],
      officer: ['නිලධාරී පිවිසුම', 'බල ප්‍රදේශ දසුන, ප්‍රමුඛතා සහ SMS dry run'],
      capabilities: ['වේදිකා හැකියාවන්', 'දෙපාර්ශ්වයට කළ හැකි දේ'],
      ai: ['AI ආදර්ශන', 'අනුකරණ Google AI ක්‍රියාවලි'],
      purpose: ['අපේ අරමුණ', 'ගැටලුව සහ එයින් පීඩා විඳින්නන්'],
      direction: ['ඉලක්කය, දැක්ම සහ මෙහෙවර', 'අප යන දිශාව'],
      team: ['Team Nova', 'කණ්ඩායම වැඩ කරන ආකාරය'],
      history: ['ව්‍යාපෘති ගමන', 'අදහස වර්ධනය වූ අයුරු'],
      heritage: ['ශ්‍රී ලාංකික භූ දර්ශන', 'තේ, වී, එළවළු සහ වැව්'],
      climate: ['දේශගුණික ඔරොත්තු දීම', 'කාලගුණය කුඹුර වෙනස් කරන අයුරු බලන්න'],
      technology: ['තාක්ෂණය', 'සම්බන්ධ වූ ක්‍රියාවලිය'],
      crops: ['බෝග ගවේෂකය', 'නියමු බෝග පහ'],
    },
    menu: 'මෙනුව', closeMenu: 'මෙනුව වසන්න', home: 'Team Nova මුල් පිටුව',
    toolbar: { previous: 'පෙර දර්ශනය', next: 'ඊළඟ දර්ශනය', play: 'දර්ශන ධාවනය කරන්න', pause: 'දර්ශන නවත්වන්න', choose: 'දර්ශනයක් තෝරන්න', environment: 'පරිසරය', close: 'පරිසර පාලන වසන්න', crop: 'බෝගය', season: 'කන්නය', weather: 'කාලගුණය', time: 'දවසේ වේලාව', growth: 'වර්ධන අවධිය', motion: 'චලනය', auto: 'ස්වයංක්‍රීයට ආපසු', automatic: 'ස්වයංක්‍රීය (ශ්‍රී ලංකා වේලාව)', manual: 'අතින් පෙරදසුන', note: 'දෘශ්‍ය අනුකරණයක් පමණි. ගොවිපළ වාර්තා, කාලගුණ අගයන් සහ අනතුරු ඇඟවීම් වෙනස් නොවේ.', photo: 'ඡායාරූපය', art: 'ඉදිරිපස පැළ සහ කාලගුණය චිත්‍රණ වේ.' },
    weather: ['පැහැදිලි', 'අව්ව', 'තරමක් වළාකුළු', 'වළාකුළු පිරි', 'සුළං', 'සිහින් වැස්ස', 'තද වැස්ස', 'ගිගුරුම් කුණාටු'],
    times: ['අලුයම', 'උදෑසන', 'මධ්‍යාහ්නය', 'දහවල්', 'සවස', 'සැන්දෑව', 'රාත්‍රිය'],
    crops: ['වී', 'මිරිස්', 'තක්කාලි', 'කැරට්', 'අර්තාපල්'],
    growth: ['බීජ පැළ', 'වර්ධක', 'මේරූ'],
    motion: ['සිනමාමය', 'සමතුලිත', 'අඩු කළ'],
    forecast: { demo: 'ආදර්ශන දත්ත', simulated: 'අනුකරණ', rain: 'වැසි', wind: 'සුළඟ', next: 'ඉදිරි පැය', source: 'Offline ආදර්ශන දත්ත — සජීවී අනාවැකියක් නොවේ', unavailable: 'ආදර්ශන කාලගුණ දත්ත නොමැත.', loading: 'ආදර්ශන දත්ත පූරණය වෙමින්…' },
    heritage: { title: 'ශ්‍රී ලාංකික කෘෂි භූ දර්ශන', body: 'මෙම වේදිකාව සැලසුම් කරන්නේ මෙවන් ස්ථාන සහ වගා ක්‍රම වටාය. ඡායාරූප විවෘත බලපත්‍ර යටතේ ඇත; සම්පූර්ණ තිරයේ බැලීමට එකක් තෝරන්න.', view: 'මෙම දර්ශනය පෙන්වන්න', credits: 'ඡායාරූප හිමිකම්' },
  },
  ta: {
    menus: {
      platform: { label: 'தளம்', intro: 'ஒரே தளம், வயலின் இரு பக்கமும்' },
      about: { label: 'எங்களைப் பற்றி', intro: 'Team Nova இதை ஏன் உருவாக்குகிறது' },
      explore: { label: 'ஆராயுங்கள்', intro: 'நிலமும் அதன் பின்னுள்ள தொழில்நுட்பமும்' },
    },
    items: {
      farmer: ['விவசாயி தளம்', 'பண்ணை, வானிலை, பணிகள், பாதுகாப்பு'],
      officer: ['அலுவலர் தளம்', 'அதிகார எல்லைப் பார்வை, முன்னுரிமை, SMS dry run'],
      capabilities: ['தளத்தின் திறன்கள்', 'இரு தரப்பும் செய்யக்கூடியவை'],
      ai: ['AI செயல்விளக்கங்கள்', 'போலச்செய்த Google AI செயல்முறைகள்'],
      purpose: ['எங்கள் நோக்கம்', 'பிரச்சினையும் பாதிக்கப்படுவோரும்'],
      direction: ['இலக்கு, தொலைநோக்கு, செயற்பணி', 'நாம் செல்லும் திசை'],
      team: ['Team Nova', 'குழு பணியாற்றும் விதம்'],
      history: ['திட்டப் பயணம்', 'எண்ணம் வளர்ந்த விதம்'],
      heritage: ['இலங்கை நிலக்காட்சிகள்', 'தேயிலை, நெல், மரக்கறி, குளங்கள்'],
      climate: ['காலநிலைத் தாங்குதிறன்', 'வானிலை வயலை மாற்றுவதைப் பாருங்கள்'],
      technology: ['தொழில்நுட்பம்', 'இணைந்த செயல்முறை'],
      crops: ['பயிர் ஆய்வு', 'ஐந்து முன்னோடிப் பயிர்கள்'],
    },
    menu: 'பட்டி', closeMenu: 'பட்டியை மூடு', home: 'Team Nova முகப்பு',
    toolbar: { previous: 'முந்தைய காட்சி', next: 'அடுத்த காட்சி', play: 'காட்சிகளை இயக்கு', pause: 'காட்சிகளை நிறுத்து', choose: 'காட்சியைத் தேர்வுசெய்', environment: 'சூழல்', close: 'சூழல் கட்டுப்பாட்டை மூடு', crop: 'பயிர்', season: 'பருவம்', weather: 'வானிலை', time: 'நேரம்', growth: 'வளர்ச்சி நிலை', motion: 'அசைவு', auto: 'தானியங்கிக்குத் திரும்பு', automatic: 'தானியங்கி (இலங்கை நேரம்)', manual: 'கைமுறை முன்னோட்டம்', note: 'காட்சிப் போலச்செய்தல் மட்டுமே. பண்ணைப் பதிவுகள், வானிலை அளவுகள், எச்சரிக்கைகள் மாறாது.', photo: 'புகைப்படம்', art: 'முன்புறச் செடிகளும் வானிலையும் சித்திரங்கள்.' },
    weather: ['தெளிவு', 'வெயில்', 'ஓரளவு மேகம்', 'மேகமூட்டம்', 'காற்று', 'லேசான மழை', 'கனமழை', 'இடியுடன் புயல்'],
    times: ['விடியல்', 'காலை', 'நண்பகல்', 'பிற்பகல்', 'மாலை', 'அந்தி', 'இரவு'],
    crops: ['நெல்', 'மிளகாய்', 'தக்காளி', 'கேரட்', 'உருளைக்கிழங்கு'],
    growth: ['நாற்று', 'வளர்ச்சி', 'முதிர்ச்சி'],
    motion: ['திரைப்பட', 'சமநிலை', 'குறைந்த'],
    forecast: { demo: 'செயல்விளக்கத் தரவு', simulated: 'போலச்செய்தது', rain: 'மழை', wind: 'காற்று', next: 'அடுத்த மணிநேரங்கள்', source: 'இணையமில்லா செயல்விளக்கத் தரவு — நேரடி முன்னறிவிப்பு அல்ல', unavailable: 'செயல்விளக்க வானிலை இல்லை.', loading: 'தரவு ஏற்றப்படுகிறது…' },
    heritage: { title: 'இலங்கை விவசாய நிலக்காட்சிகள்', body: 'இத்தளம் இத்தகைய இடங்களையும் விவசாய முறைகளையும் மையமாகக் கொண்டு வடிவமைக்கப்படுகிறது. புகைப்படங்கள் திறந்த உரிமத்தின் கீழ்; முழுத்திரையில் காண ஒன்றைத் தேர்வுசெய்யுங்கள்.', view: 'இக்காட்சியைக் காட்டு', credits: 'புகைப்பட உரிமை' },
  },
};

export const WEATHER_IDS = ['clear', 'sunny', 'partly_cloudy', 'cloudy', 'windy', 'light_rain', 'rainy', 'thunderstorm'] as const;
export const TIME_IDS = ['dawn', 'morning', 'midday', 'afternoon', 'evening', 'dusk', 'night'] as const;
export const CROP_IDS = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'] as const;
export const GROWTH_IDS = ['seedling', 'vegetative', 'mature'] as const;
export const MOTION_IDS = ['cinematic', 'balanced', 'essential'] as const;

export const chrome = (lang: LangCode) => CHROME[lang];
