import type { LangCode } from './translations';

/**
 * Public homepage copy (English, Sinhala, Tamil). Every language carries the same shape.
 * Sinhala and Tamil wording should still be reviewed by native speakers on the team.
 */
type Pair = [string, string];

export interface HomeCopy {
  nav: {
    capabilities: string;
    portals: string;
    crops: string;
    about: string;
    signIn: string;
    start: string;
    menu: string;
    closeMenu: string;
    home: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    body: string;
    primary: string;
    secondary: string;
    stats: Pair[];
  };
  snapshot: {
    title: string;
    subtitle: string;
    items: Pair[];
    riskTitle: string;
    risk: [string, string, string];
    coverage: string;
  };
  capabilities: { eyebrow: string; title: string; body: string; items: Pair[] };
  portals: {
    eyebrow: string;
    title: string;
    body: string;
    farmer: { title: string; tagline: string; items: string[]; cta: string; alt: string };
    officer: { title: string; tagline: string; items: string[]; cta: string };
  };
  footer: {
    tagline: string;
    explore: string;
    links: { purpose: string; team: string; history: string; technology: string; crops: string };
    rights: string;
    photo: string;
    credits: string;
  };
  /** Accessible labels for the hero's landscape backdrop controls. `item` takes {n}, {total} and {name}. */
  scenes: { label: string; previous: string; next: string; pause: string; play: string; item: string };
}

export const HOME_COPY: Record<LangCode, HomeCopy> = {
  en: {
    nav: {
      capabilities: 'Capabilities',
      portals: 'Portals',
      crops: 'Crops',
      about: 'About',
      signIn: 'Sign in',
      start: 'Get started',
      menu: 'Menu',
      closeMenu: 'Close menu',
      home: 'Growing Resilience Sri Lanka home',
    },
    hero: {
      eyebrow: 'Climate-resilient agriculture for Sri Lanka',
      title: 'Protect your harvest before the weather turns.',
      body: 'Hyper-local risk alerts, AI crop and soil checks and daily field actions for farmers, with district triage and targeted SMS for agricultural officers.',
      primary: 'Register as a farmer',
      secondary: 'Officer sign in',
      stats: [
        ['12', 'DS divisions'],
        ['3', 'Climate zones'],
        ['5', 'Pilot crops'],
        ['3', 'Languages'],
      ],
    },
    snapshot: {
      title: 'Your field, at a glance',
      subtitle: 'Everything a farmer and an officer needs in one view',
      items: [
        ['Weather and risk alerts', '72-hour forecast with flood and drought warnings for your division'],
        ['AI crop and soil checks', 'Photo diagnosis for leaf disease and soil condition'],
        ['Plot-level action checklist', 'Daily tasks timed around rain, wind and crop stage'],
        ['Officer district triage', 'SOS and damage reports ranked by urgency'],
      ],
      riskTitle: 'Risk levels',
      risk: ['Normal · 0–39%', 'Watch · 40–79%', 'High · 80–100%'],
      coverage: 'Kalutara · Anuradhapura · Nuwara Eliya',
    },
    capabilities: {
      eyebrow: 'Core capabilities',
      title: 'One platform from forecast to field action',
      body: 'Built around the realities of wet-zone floodplains, dry-zone tank country and highland vegetable slopes.',
      items: [
        ['Hyper-local climate alerts', 'Division-level rainfall, wind and temperature turned into clear flood and drought risk with transparent, rule-based scoring.'],
        ['AI crop and soil diagnostics', 'Plant Doctor and Soil Vision read a photo of a leaf or topsoil and return plain-language guidance with stated uncertainty.'],
        ['Disaster preparedness and SOS', 'Pre-storm checklists, one-tap SOS with plot details, damage reports and emergency hotlines in every language.'],
        ['Measured sustainability impact', 'Water, fertilizer, energy, cost and emissions saved, estimated from fixed per-acre factors for every protected acre.'],
      ],
    },
    portals: {
      eyebrow: 'Two portals, one platform',
      title: 'Built for both sides of the field',
      body: 'Farmers register in minutes with a mobile number. Agricultural officers sign in to a dashboard locked to their own DS division.',
      farmer: {
        title: 'Farmer Portal',
        tagline: 'Know what is coming and what to do today.',
        items: [
          'Register plots, crops, area and planting dates',
          'Daily action checklist matched to the forecast',
          'Plant Doctor and Soil Vision photo checks',
          'One-tap SOS and damage reporting',
        ],
        cta: 'Register as a farmer',
        alt: 'Already registered? Sign in',
      },
      officer: {
        title: 'Officer Portal',
        tagline: 'See your division and respond first where it matters.',
        items: [
          'Dashboard locked to your DS division',
          'Risk map, farmers, plots and crop mix',
          'Relief triage queue ranked by urgency',
          'Geo-targeted trilingual SMS alerts',
        ],
        cta: 'Officer sign in',
      },
    },
    footer: {
      tagline: 'Climate, disaster and crop protection for Sri Lankan farming communities.',
      explore: 'Explore',
      links: { purpose: 'Our purpose', team: 'Team', history: 'Journey', technology: 'Technology', crops: 'Crop explorer' },
      rights: '© 2026 Team Nova · AI Kasthiram, DevFest Sri Lanka 2026 · Sustainability Track',
      photo: 'Photo',
      credits: 'Photo credits',
    },
    scenes: {
      label: 'Sri Lankan farming landscapes',
      previous: 'Previous landscape',
      next: 'Next landscape',
      pause: 'Pause landscapes',
      play: 'Play landscapes',
      item: 'Landscape {n} of {total}: {name}',
    },
  },
  si: {
    nav: {
      capabilities: 'හැකියාවන්',
      portals: 'පිවිසුම්',
      crops: 'බෝග',
      about: 'අපි ගැන',
      signIn: 'පිවිසෙන්න',
      start: 'ආරම්භ කරන්න',
      menu: 'මෙනුව',
      closeMenu: 'මෙනුව වසන්න',
      home: 'Growing Resilience Sri Lanka මුල් පිටුව',
    },
    hero: {
      eyebrow: 'ශ්‍රී ලංකාව සඳහා දේශගුණයට ඔරොත්තු දෙන කෘෂිකර්මය',
      title: 'කාලගුණය වෙනස් වීමට පෙර ඔබේ අස්වැන්න රැකගන්න.',
      body: 'ගොවීන්ට ප්‍රදේශයටම ගැළපෙන අවදානම් අනතුරු ඇඟවීම්, AI බෝග සහ පස් පරීක්ෂා සහ දෛනික ක්ෂේත්‍ර ක්‍රියා; කෘෂිකර්ම නිලධාරීන්ට ප්‍රාදේශීය ප්‍රමුඛතා සහ ඉලක්කගත SMS.',
      primary: 'ගොවියෙකු ලෙස ලියාපදිංචි වන්න',
      secondary: 'නිලධාරී පිවිසුම',
      stats: [
        ['12', 'ප්‍රාදේශීය ලේකම් කොට්ඨාස'],
        ['3', 'දේශගුණික කලාප'],
        ['5', 'නියමු බෝග'],
        ['3', 'භාෂා'],
      ],
    },
    snapshot: {
      title: 'ඔබේ කෙත, එක බැල්මකින්',
      subtitle: 'ගොවියාට සහ නිලධාරියාට අවශ්‍ය සියල්ල එක් දසුනක',
      items: [
        ['කාලගුණ සහ අවදානම් අනතුරු ඇඟවීම්', 'ඔබේ කොට්ඨාසයට පැය 72 අනාවැකිය, ගංවතුර සහ නියඟ අනතුරු ඇඟවීම් සමග'],
        ['AI බෝග සහ පස් පරීක්ෂා', 'ඡායාරූපයකින් කොළ රෝග සහ පසෙහි තත්ත්වය හඳුනාගැනීම'],
        ['වගා බිමට ගැළපෙන ක්‍රියා ලැයිස්තුව', 'වැසි, සුළඟ සහ බෝග අවධියට අනුව දෛනික කාර්යයන්'],
        ['නිලධාරී ප්‍රාදේශීය ප්‍රමුඛතා', 'SOS සහ හානි වාර්තා හදිසිතාව අනුව පෙළගැස්වීම'],
      ],
      riskTitle: 'අවදානම් මට්ටම්',
      risk: ['සාමාන්‍ය · 0–39%', 'අවධානය · 40–79%', 'ඉහළ · 80–100%'],
      coverage: 'කළුතර · අනුරාධපුරය · නුවරඑළිය',
    },
    capabilities: {
      eyebrow: 'ප්‍රධාන හැකියාවන්',
      title: 'අනාවැකියේ සිට කෙතේ ක්‍රියාව දක්වා එකම වේදිකාවක්',
      body: 'තෙත් කලාපයේ ගංවතුර තැනිතලා, වියළි කලාපයේ වැව් ගම්මාන සහ කඳුකර එළවළු බෑවුම්වල යථාර්ථය වටා ගොඩනැඟූවකි.',
      items: [
        ['ප්‍රදේශයටම ගැළපෙන දේශගුණ අනතුරු ඇඟවීම්', 'කොට්ඨාස මට්ටමේ වැසි, සුළඟ සහ උෂ්ණත්වය, විනිවිද පෙනෙන නීති පදනම් ලකුණු ක්‍රමයකින් ගංවතුර සහ නියඟ අවදානමක් ලෙස පැහැදිලි කෙරේ.'],
        ['AI බෝග සහ පස් විශ්ලේෂණය', 'Plant Doctor සහ Soil Vision කොළයක හෝ මතුපිට පසෙහි ඡායාරූපයක් කියවා, අවිනිශ්චිතතාව සඳහන් කරමින් සරල මඟපෙන්වීමක් දෙයි.'],
        ['ආපදා සූදානම සහ SOS', 'කුණාටුවට පෙර ලැයිස්තු, වගා බිම් විස්තර සහිත එක් ස්පර්ශයේ SOS, හානි වාර්තා සහ හදිසි ඇමතුම් අංක සෑම භාෂාවකින්ම.'],
        ['මැනිය හැකි තිරසාර බලපෑම', 'ආරක්ෂා කළ සෑම අක්කරයකටම ඉතිරි වූ ජලය, පොහොර, බලශක්තිය, මුදල් සහ විමෝචන, අක්කරයකට නියත සාධක මත ඇස්තමේන්තු කෙරේ.'],
      ],
    },
    portals: {
      eyebrow: 'පිවිසුම් දෙකක්, එක් වේදිකාවක්',
      title: 'කුඹුරේ දෙපැත්තටම ගොඩනැඟූවකි',
      body: 'ගොවීන් ජංගම දුරකථන අංකයකින් මිනිත්තු කිහිපයකින් ලියාපදිංචි වේ. කෘෂිකර්ම නිලධාරීන් තම ප්‍රාදේශීය ලේකම් කොට්ඨාසයට පමණක් සීමා වූ පුවරුවකට පිවිසේ.',
      farmer: {
        title: 'ගොවි පිවිසුම',
        tagline: 'එන දේ දැනගෙන අද කළ යුතු දේ කරන්න.',
        items: [
          'වගා බිම්, බෝග, ප්‍රමාණය සහ සිටවූ දින ලියාපදිංචි කරන්න',
          'අනාවැකියට ගැළපෙන දෛනික ක්‍රියා ලැයිස්තුව',
          'Plant Doctor සහ Soil Vision ඡායාරූප පරීක්ෂා',
          'එක් ස්පර්ශයේ SOS සහ හානි වාර්තා කිරීම',
        ],
        cta: 'ගොවියෙකු ලෙස ලියාපදිංචි වන්න',
        alt: 'දැනටමත් ලියාපදිංචිද? පිවිසෙන්න',
      },
      officer: {
        title: 'නිලධාරී පිවිසුම',
        tagline: 'ඔබේ කොට්ඨාසය දැක, වැදගත්ම තැනට පළමුව ප්‍රතිචාර දක්වන්න.',
        items: [
          'ඔබේ ප්‍රාදේශීය ලේකම් කොට්ඨාසයට සීමා වූ පුවරුව',
          'අවදානම් සිතියම, ගොවීන්, වගා බිම් සහ බෝග ව්‍යාප්තිය',
          'හදිසිතාව අනුව පෙළගැස්වූ සහන ප්‍රමුඛතා පෝලිම',
          'ප්‍රදේශ ඉලක්කගත ත්‍රෛභාෂා SMS අනතුරු ඇඟවීම්',
        ],
        cta: 'නිලධාරී පිවිසුම',
      },
    },
    footer: {
      tagline: 'ශ්‍රී ලාංකික ගොවි ප්‍රජාවන් සඳහා දේශගුණ, ආපදා සහ බෝග ආරක්ෂණය.',
      explore: 'ගවේෂණය',
      links: { purpose: 'අපේ අරමුණ', team: 'කණ්ඩායම', history: 'ගමන', technology: 'තාක්ෂණය', crops: 'බෝග ගවේෂකය' },
      rights: '© 2026 Team Nova · AI Kasthiram, DevFest Sri Lanka 2026 · තිරසාරත්ව අංශය',
      photo: 'ඡායාරූපය',
      credits: 'ඡායාරූප හිමිකම්',
    },
    scenes: {
      label: 'ශ්‍රී ලාංකික ගොවි භූ දර්ශන',
      previous: 'පෙර භූ දර්ශනය',
      next: 'ඊළඟ භූ දර්ශනය',
      pause: 'භූ දර්ශන නවත්වන්න',
      play: 'භූ දර්ශන ධාවනය කරන්න',
      item: 'භූ දර්ශනය {n}/{total}: {name}',
    },
  },
  ta: {
    nav: {
      capabilities: 'திறன்கள்',
      portals: 'தளங்கள்',
      crops: 'பயிர்கள்',
      about: 'எங்களைப் பற்றி',
      signIn: 'உள்நுழை',
      start: 'தொடங்குங்கள்',
      menu: 'பட்டி',
      closeMenu: 'பட்டியை மூடு',
      home: 'Growing Resilience Sri Lanka முகப்பு',
    },
    hero: {
      eyebrow: 'இலங்கைக்கான காலநிலைத் தாங்குதிறன் கொண்ட விவசாயம்',
      title: 'வானிலை மாறும் முன் உங்கள் அறுவடையைப் பாதுகாக்கவும்.',
      body: 'விவசாயிகளுக்கு உள்ளூர் அபாய எச்சரிக்கைகள், AI பயிர் மற்றும் மண் பரிசோதனை, தினசரி வயல் செயல்கள்; விவசாய அலுவலர்களுக்கு பிரதேச முன்னுரிமைப்படுத்தல் மற்றும் இலக்கு SMS.',
      primary: 'விவசாயியாகப் பதிவு செய்க',
      secondary: 'அலுவலர் உள்நுழைவு',
      stats: [
        ['12', 'பிரதேச செயலகப் பிரிவுகள்'],
        ['3', 'காலநிலை வலயங்கள்'],
        ['5', 'முன்னோடிப் பயிர்கள்'],
        ['3', 'மொழிகள்'],
      ],
    },
    snapshot: {
      title: 'உங்கள் வயல், ஒரே பார்வையில்',
      subtitle: 'விவசாயிக்கும் அலுவலருக்கும் தேவையான அனைத்தும் ஒரே இடத்தில்',
      items: [
        ['வானிலை மற்றும் அபாய எச்சரிக்கைகள்', 'உங்கள் பிரிவுக்கான 72 மணிநேர முன்னறிவிப்பு, வெள்ள மற்றும் வறட்சி எச்சரிக்கைகளுடன்'],
        ['AI பயிர் மற்றும் மண் பரிசோதனை', 'புகைப்படம் மூலம் இலை நோய் மற்றும் மண் நிலை கண்டறிதல்'],
        ['நில அளவிலான செயல் பட்டியல்', 'மழை, காற்று, பயிர் வளர்ச்சி நிலைக்கேற்ற தினசரிப் பணிகள்'],
        ['அலுவலர் பிரதேச முன்னுரிமை', 'SOS மற்றும் சேத அறிக்கைகள் அவசரத்தின்படி வரிசைப்படுத்தப்படும்'],
      ],
      riskTitle: 'அபாய நிலைகள்',
      risk: ['இயல்பு · 0–39%', 'கவனம் · 40–79%', 'உயர் · 80–100%'],
      coverage: 'களுத்துறை · அநுராதபுரம் · நுவரெலியா',
    },
    capabilities: {
      eyebrow: 'முக்கியத் திறன்கள்',
      title: 'முன்னறிவிப்பு முதல் வயல் செயல் வரை ஒரே தளம்',
      body: 'ஈர வலய வெள்ளச் சமவெளிகள், உலர் வலயக் குளக் கிராமங்கள், மலைநாட்டு மரக்கறிச் சரிவுகளின் யதார்த்தத்தை மையமாகக் கொண்டது.',
      items: [
        ['உள்ளூர் காலநிலை எச்சரிக்கைகள்', 'பிரிவு மட்ட மழை, காற்று, வெப்பநிலை ஆகியவை வெளிப்படையான விதி அடிப்படையிலான மதிப்பீட்டின் மூலம் தெளிவான வெள்ள, வறட்சி அபாயமாக மாற்றப்படுகின்றன.'],
        ['AI பயிர் மற்றும் மண் பகுப்பாய்வு', 'Plant Doctor மற்றும் Soil Vision இலை அல்லது மேல்மண் புகைப்படத்தைப் படித்து, நிச்சயமின்மையைக் குறிப்பிட்டு எளிய வழிகாட்டல் தருகின்றன.'],
        ['பேரிடர் தயார்நிலை மற்றும் SOS', 'புயலுக்கு முந்தைய பட்டியல்கள், நில விவரங்களுடன் ஒரு தொடுதல் SOS, சேத அறிக்கைகள், அவசர இலக்கங்கள் அனைத்து மொழிகளிலும்.'],
        ['அளவிடக்கூடிய நிலைத்தன்மைத் தாக்கம்', 'பாதுகாக்கப்பட்ட ஒவ்வொரு ஏக்கருக்கும் சேமிக்கப்பட்ட நீர், உரம், ஆற்றல், செலவு, உமிழ்வு ஆகியவை ஏக்கருக்கான நிலையான காரணிகளிலிருந்து மதிப்பிடப்படுகின்றன.'],
      ],
    },
    portals: {
      eyebrow: 'இரண்டு தளங்கள், ஒரே அமைப்பு',
      title: 'வயலின் இரு பக்கத்துக்காகவும் உருவாக்கப்பட்டது',
      body: 'விவசாயிகள் கைபேசி இலக்கத்துடன் சில நிமிடங்களில் பதிவு செய்யலாம். விவசாய அலுவலர்கள் தமது பிரதேச செயலகப் பிரிவுக்கு மட்டுமான பலகையில் உள்நுழைவர்.',
      farmer: {
        title: 'விவசாயி தளம்',
        tagline: 'வருவதை அறிந்து இன்று செய்ய வேண்டியதைச் செய்யுங்கள்.',
        items: [
          'நிலங்கள், பயிர்கள், பரப்பளவு, நடவு தேதிகளைப் பதிவு செய்க',
          'முன்னறிவிப்புக்கேற்ற தினசரிச் செயல் பட்டியல்',
          'Plant Doctor மற்றும் Soil Vision புகைப்படப் பரிசோதனை',
          'ஒரு தொடுதல் SOS மற்றும் சேத அறிக்கை',
        ],
        cta: 'விவசாயியாகப் பதிவு செய்க',
        alt: 'ஏற்கனவே பதிவு செய்தவரா? உள்நுழைக',
      },
      officer: {
        title: 'அலுவலர் தளம்',
        tagline: 'உங்கள் பிரிவைப் பார்த்து, முக்கியமான இடத்தில் முதலில் செயல்படுங்கள்.',
        items: [
          'உங்கள் பிரதேச செயலகப் பிரிவுக்கு மட்டுமான பலகை',
          'அபாய வரைபடம், விவசாயிகள், நிலங்கள், பயிர்ப் பரவல்',
          'அவசரத்தின்படி வரிசைப்படுத்திய நிவாரண முன்னுரிமை',
          'பகுதி இலக்கு மும்மொழி SMS எச்சரிக்கைகள்',
        ],
        cta: 'அலுவலர் உள்நுழைவு',
      },
    },
    footer: {
      tagline: 'இலங்கை விவசாயச் சமூகங்களுக்கான காலநிலை, பேரிடர், பயிர்ப் பாதுகாப்பு.',
      explore: 'ஆராயுங்கள்',
      links: { purpose: 'எங்கள் நோக்கம்', team: 'குழு', history: 'பயணம்', technology: 'தொழில்நுட்பம்', crops: 'பயிர் ஆய்வு' },
      rights: '© 2026 Team Nova · AI Kasthiram, DevFest Sri Lanka 2026 · நிலைத்தன்மைப் பிரிவு',
      photo: 'புகைப்படம்',
      credits: 'புகைப்பட உரிமை',
    },
    scenes: {
      label: 'இலங்கை விவசாய நிலக்காட்சிகள்',
      previous: 'முந்தைய நிலக்காட்சி',
      next: 'அடுத்த நிலக்காட்சி',
      pause: 'நிலக்காட்சிகளை நிறுத்து',
      play: 'நிலக்காட்சிகளை இயக்கு',
      item: 'நிலக்காட்சி {n}/{total}: {name}',
    },
  },
};
