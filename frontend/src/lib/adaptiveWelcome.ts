import { LangCode } from '../i18n/translations';
import { TimeOfDay } from '../context/EnvironmentContext';
import { AuthUser } from '../types/app';

export interface AdaptiveWelcomeInput {
  lang: LangCode;
  timeOfDay: TimeOfDay;
  user?: AuthUser | null;
  isNewlyRegistered?: boolean;
  weatherCondition?: string;
  floodRisk?: string;
  rainMmHr?: number;
  activeCrop?: string;
  season?: string;
  pendingTasksCount?: number;
  completedTasksCount?: number;
  sosCount?: number;
  pendingReportsCount?: number;
  divisionName?: string;
}

export interface AdaptiveWelcomeResult {
  greeting: string;
  subtitle: string;
}

const TIME_GREETINGS: Record<LangCode, Record<TimeOfDay, string>> = {
  en: {
    dawn: 'Good morning',
    morning: 'Good morning',
    midday: 'Good afternoon',
    afternoon: 'Good afternoon',
    evening: 'Good evening',
    dusk: 'Good evening',
    night: 'Good evening',
  },
  si: {
    dawn: 'සුබ උදෑසනක්',
    morning: 'සුබ උදෑසනක්',
    midday: 'සුබ දහවලක්',
    afternoon: 'සුබ දහවලක්',
    evening: 'සුබ සැන්දෑවක්',
    dusk: 'සුබ සැන්දෑවක්',
    night: 'සුබ රාත්‍රියක්',
  },
  ta: {
    dawn: 'காலை வணக்கம்',
    morning: 'காலை வணக்கம்',
    midday: 'மதிய வணக்கம்',
    afternoon: 'மதிய வணக்கம்',
    evening: 'மாலை வணக்கம்',
    dusk: 'மாலை வணக்கம்',
    night: 'இனிய இரவு வணக்கம்',
  },
};

const CROP_LABELS: Record<LangCode, Record<string, string>> = {
  en: {
    paddy: 'Paddy',
    tomato: 'Tomato',
    chilli: 'Chilli',
    carrot: 'Carrot',
    potato: 'Potato',
  },
  si: {
    paddy: 'වී',
    tomato: 'තක්කාලි',
    chilli: 'මිරිස්',
    carrot: 'කැරට්',
    potato: 'අර්තාපල්',
  },
  ta: {
    paddy: 'நெல்',
    tomato: 'தக்காளி',
    chilli: 'மிளகாய்',
    carrot: 'கேரட்',
    potato: 'உருளைக்கிழங்கு',
  },
};

function cropDisplay(lang: LangCode, cropId?: string): string {
  if (!cropId) return CROP_LABELS[lang].paddy;
  const key = cropId.toLowerCase();
  return CROP_LABELS[lang][key] || cropId;
}

export function buildAdaptiveWelcome(input: AdaptiveWelcomeInput): AdaptiveWelcomeResult {
  const {
    lang,
    timeOfDay,
    user,
    isNewlyRegistered = false,
    weatherCondition = 'cloudy',
    floodRisk = 'low',
    rainMmHr = 0,
    activeCrop,
    season = 'Maha',
    pendingTasksCount = 0,
    completedTasksCount = 0,
    sosCount = 0,
    pendingReportsCount = 0,
    divisionName,
  } = input;

  const salutation = TIME_GREETINGS[lang][timeOfDay];
  const divLabel = divisionName || user?.ds_division_id || 'Sri Lanka';
  const cropName = cropDisplay(lang, activeCrop);
  const isStormyOrWet =
    floodRisk === 'severe' ||
    weatherCondition === 'thunderstorm' ||
    weatherCondition === 'rainy' ||
    rainMmHr >= 6;

  // 1. Public Home Page — Visitor (not signed in)
  if (!user) {
    if (lang === 'si') {
      const greeting = `${salutation} · Team Nova වෙත සාදරයෙන් පිළිගනිමු`;
      const subtitle = isStormyOrWet
        ? 'වර්ෂාපතන තත්ත්වයන් හමුවේ ඔබේ වගා බිම් ආරක්ෂා කර ගැනීමට සජීවී කාලගුණ මඟපෙන්වීම සූදානම්.'
        : weatherCondition === 'sunny'
        ? 'පැහැදිලි දිවා කාලගුණයක් යටතේ අද දවසේ වගා තීරණ සඳහා සජීවී බෝග සහ කාලගුණ බුද්ධි දත්ත සූදානම්.'
        : 'ශ්‍රී ලංකාවේ ගොවීන් සහ කෘෂිකර්ම නිලධාරීන් සඳහා දේශගුණික බුද්ධි වේදිකාව.';
      return { greeting, subtitle };
    }
    if (lang === 'ta') {
      const greeting = `${salutation} · Team Nova-விற்கு வரவேற்கிறோம்`;
      const subtitle = isStormyOrWet
        ? 'மழை மற்றும் வெள்ள அபாயங்களில் பயிர்களைப் பாதுகாக்க நேரடி வானிலை வழிகாட்டல் தயாராக உள்ளது.'
        : weatherCondition === 'sunny'
        ? 'தெளிவான வானிலையில் இன்றைய வயல் முடிவுகளுக்கான நேரடிப் பயிர் மற்றும் வானிலை தகவல்கள் தயார்.'
        : 'இலங்கை விவசாயிகள் மற்றும் வேளாண் அதிகாரிகளுக்கான காலநிலை நுண்ணறிவுத் தளம்.';
      return { greeting, subtitle };
    }
    const greeting = `${salutation} · Welcome to Team Nova`;
    const subtitle = isStormyOrWet
      ? 'Monsoon protection and live rainfall windows are active to safeguard harvests.'
      : weatherCondition === 'sunny'
      ? 'Clear field conditions today — live Sri Lankan crop and weather intelligence is ready.'
      : 'Calm climate-smart agriculture and disaster protection built for Sri Lanka.';
    return { greeting, subtitle };
  }

  // 2. Farmer Context (Farmer Portal or returning Farmer on Home)
  if (user.role === 'farmer') {
    if (lang === 'si') {
      const greeting = isNewlyRegistered
        ? `ආයුබෝවන් ${user.full_name} — ඔබේ ගොවිපළ පුවරුව සූදානම්`
        : `${salutation}, ${user.full_name}`;
      let subtitle: string;
      if (isStormyOrWet) {
        subtitle = `${divLabel} ප්‍රදේශයේ වැසි/ජල අවදානම පවතී — ${cropName} වගාව සඳහා ජල බැසයාමට ප්‍රමුඛතාව දෙන්න.`;
      } else if (completedTasksCount > 0 && pendingTasksCount === 0) {
        subtitle = `අද දින ${cropName} (${season} කන්නය) ආරක්ෂිත කාර්යයන් ${completedTasksCount} සම්පූර්ණයි.`;
      } else if (pendingTasksCount > 0) {
        subtitle = `${cropName} (${season} කන්නය) සඳහා අද ඉතිරි කාර්යයන් ${pendingTasksCount}ක් සහ කාලගුණ මඟපෙන්වීම ඇත.`;
      } else {
        subtitle = `${divLabel} · ${cropName} වගාව සඳහා ඔබේ දෛනික කාලගුණ සහ බෝග උපදෙස් සූදානම්.`;
      }
      return { greeting, subtitle };
    }

    if (lang === 'ta') {
      const greeting = isNewlyRegistered
        ? `வணக்கம் ${user.full_name} — உங்கள் பண்ணைப் பலகை தயார்`
        : `${salutation}, ${user.full_name}`;
      let subtitle: string;
      if (isStormyOrWet) {
        subtitle = `${divLabel} பகுதியில் மழை/வெள்ள எச்சரிக்கை — ${cropName} வயலில் வடிகால் பாதுகாப்பிற்கு முன்னுரிமை அளியுங்கள்.`;
      } else if (completedTasksCount > 0 && pendingTasksCount === 0) {
        subtitle = `இன்றைய ${cropName} (${season} பருவம்) பாதுகாப்புப் பணிகள் ${completedTasksCount} நிறைவடைந்தன.`;
      } else if (pendingTasksCount > 0) {
        subtitle = `${cropName} (${season} பருவம்) பயிருக்காக இன்று ${pendingTasksCount} பணிகள் மற்றும் வானிலை வழிகாட்டல் உள்ளது.`;
      } else {
        subtitle = `${divLabel} · ${cropName} சாகுபடிக்கான நேரடி வானிலை மற்றும் வழிகாட்டல் தயார்.`;
      }
      return { greeting, subtitle };
    }

    const greeting = isNewlyRegistered
      ? `Ayubowan, ${user.full_name} — your farm workspace is ready`
      : `${salutation}, ${user.full_name}`;
    let subtitle: string;
    if (isStormyOrWet) {
      subtitle = `Rain and drainage caution active in ${divLabel} — prioritize ${cropName} bund protection before spraying.`;
    } else if (completedTasksCount > 0 && pendingTasksCount === 0) {
      subtitle = `All ${completedTasksCount} protective tasks for ${cropName} (${season} Season) are complete today.`;
    } else if (pendingTasksCount > 0) {
      subtitle = `${pendingTasksCount} daily ${pendingTasksCount === 1 ? 'task' : 'tasks'} and today's field window await for your ${cropName} (${season} Season).`;
    } else {
      subtitle = `${divLabel} · Live weather guidance and crop monitoring are ready for your ${cropName} plot.`;
    }
    return { greeting, subtitle };
  }

  // 3. Agricultural Officer Context (Officer Portal or returning Officer on Home)
  if (lang === 'si') {
    const greeting = isNewlyRegistered
      ? `ආයුබෝවන් නිලධාරී ${user.full_name} — ${divLabel} කලාපය සක්‍රීයයි`
      : `${salutation}, ${user.full_name}`;
    let subtitle: string;
    if (sosCount > 0) {
      subtitle = `${divLabel} කොට්ඨාසයේ හදිසි SOS ඉල්ලීම් ${sosCount}ක් සහ සමාලෝචන වාර්තා ${pendingReportsCount}ක් ප්‍රමුඛතාව අපේක්ෂා කරයි.`;
    } else if (floodRisk === 'severe' || floodRisk === 'high') {
      subtitle = `${divLabel} කොට්ඨාසයේ ${floodRisk} ගංවතුර අවදානම් නිරීක්ෂණය සක්‍රීයයි.`;
    } else {
      subtitle = `${divLabel} කලාප-සීමිත බලප්‍රදේශයේ ගොවි සහ බෝග නිරීක්ෂණය සුමටව ක්‍රියාත්මක වේ.`;
    }
    return { greeting, subtitle };
  }

  if (lang === 'ta') {
    const greeting = isNewlyRegistered
      ? `வணக்கம் அதிகாரி ${user.full_name} — ${divLabel} பிரிவு தயார்`
      : `${salutation}, ${user.full_name}`;
    let subtitle: string;
    if (sosCount > 0) {
      subtitle = `${divLabel} பிரிவில் ${sosCount} அவசர SOS கோரிக்கைகள் மற்றும் ${pendingReportsCount} நிலுவை அறிக்கைகள் கவனத்தில் உள்ளன.`;
    } else if (floodRisk === 'severe' || floodRisk === 'high') {
      subtitle = `${divLabel} பிரிவில் ${floodRisk} வெள்ள அபாய கண்காணிப்பு செயலில் உள்ளது.`;
    } else {
      subtitle = `${divLabel} அனுமதிக்கப்பட்ட பிரிவின் விவசாயி மற்றும் பயிர் கண்காணிப்பு தயார் நிலையில் உள்ளது.`;
    }
    return { greeting, subtitle };
  }

  const greeting = isNewlyRegistered
    ? `Welcome, Officer ${user.full_name} — ${divLabel} jurisdiction active`
    : `${salutation}, ${user.full_name}`;
  let subtitle: string;
  if (sosCount > 0) {
    subtitle = `${sosCount} urgent SOS ${sosCount === 1 ? 'request' : 'requests'} and ${pendingReportsCount} pending damage ${pendingReportsCount === 1 ? 'report' : 'reports'} awaiting review in ${divLabel} DS.`;
  } else if (floodRisk === 'severe' || floodRisk === 'high') {
    subtitle = `Elevated ${floodRisk} flood risk monitoring is active across ${divLabel} DS.`;
  } else {
    subtitle = `Zone-locked jurisdiction telemetry and farmer resilience summaries are ready for ${divLabel} DS.`;
  }
  return { greeting, subtitle };
}
