import type { LangCode } from './translations';

/**
 * Homepage copy. Goal, Vision and Mission come from translations.ts (existing wording).
 * Everything else here is PROVISIONAL and should be reviewed by Team Nova.
 */
export interface HomeCopy {
  nav: { features: string; purpose: string; team: string; signIn: string; start: string };
  about: { eyebrow: string; title: string; body: string };
  challenges: { title: string; items: Array<[string, string]> };
  solution: { title: string; body: string; steps: Array<[string, string]> };
  direction: { title: string };
  farmer: { title: string; items: Array<[string, string]> };
  officer: { title: string; items: Array<[string, string]> };
  climate: { title: string; body: string; weather: string; time: string; auto: string; note: string; w: Record<'sunny' | 'windy' | 'light_rain' | 'thunderstorm', string>; t: Record<'morning' | 'midday' | 'evening' | 'night', string> };
  ai: { title: string; body: string; items: Array<[string, string]>; status: string };
  responsible: { title: string; items: Array<[string, string]> };
  preview: { title: string; body: string; farmer: string; officer: string; sample: string };
  team: { title: string; body: string };
  cta: { title: string; body: string; farmer: string; officer: string; demo: string };
}

export const HOME_COPY: Record<LangCode, HomeCopy> = {
  en: {
    nav: { features: 'Features', purpose: 'Our Purpose', team: 'Our Team', signIn: 'Sign In', start: 'Get Started' },
    about: { eyebrow: 'What this is', title: 'A climate and crop companion built for Sri Lanka', body: 'Growing Resilience Sri Lanka connects smallholder farmers and agriculture officers so that weather risk, crop problems and damage reports are seen early and acted on together.' },
    challenges: { title: 'The challenges on the ground', items: [['Sudden heavy rain', 'Fields flood or inputs wash away before a warning becomes an action.'], ['Wasted water and fertilizer', 'Irrigating or fertilizing just before rain costs money and pollutes waterways.'], ['Late crop-problem checks', 'Leaf damage is often noticed or confirmed after it has spread.'], ['Slow damage reporting', 'Information moves slowly between the field and the divisional office.']] },
    solution: { title: 'How the platform helps', body: 'One shared flow from the field to the officer.', steps: [['Know', 'Plain-language weather and field guidance for your crop and division.'], ['Act', 'Short daily tasks, preparedness checklists and a one-tap SOS.'], ['Coordinate', 'Officers see their own area, triage reports and prepare SMS alerts.']] },
    direction: { title: 'Where we are heading' },
    farmer: { title: 'For farmers', items: [['My farm and crops', 'Paddy, chilli, tomato, carrot and potato plots.'], ['Daily tasks', 'Small actions with a transparent impact estimate.'], ['Plant Doctor and Soil Vision', 'Photo-based guidance with clear limits.'], ['Disaster preparedness', 'Checklists, SOS and damage reports.']] },
    officer: { title: 'For agriculture officers', items: [['Own jurisdiction only', 'A view limited to the authorised division.'], ['Regional picture', 'Farmers, plots, crop mix and a map.'], ['Relief triage', 'Review reports and record follow-up.'], ['Geo-targeted SMS', 'Trilingual drafts, previewed as a dry run.']] },
    climate: { title: 'A living picture of the climate', body: 'Try it: change the weather or the time of day and watch the field respond.', weather: 'Weather', time: 'Time of day', auto: 'Back to automatic', note: 'SIMULATED visuals. They are not a forecast and never trigger an alert.', w: { sunny: 'Sunny', windy: 'Windy', light_rain: 'Light rain', thunderstorm: 'Storm' }, t: { morning: 'Morning', midday: 'Midday', evening: 'Evening', night: 'Night' } },
    ai: { title: 'Where Google AI fits', body: 'Gemini is planned for the tasks where understanding images and language genuinely helps.', items: [['Seeing', 'Describe visible leaf and soil features, including uncertainty.'], ['Explaining', 'Turn verified information into plain Sinhala, Tamil and English.'], ['Assisting', 'Help officers read and prioritise reports. People decide.']], status: 'This demonstration uses prepared sample answers. No live AI request is made.' },
    responsible: { title: 'Sustainability and responsible AI', items: [['Numbers are not guessed', 'Impact figures are labelled model estimates from fixed per-acre factors.'], ['Unknown stays unknown', 'Without an approved method, flood risk is shown as not assessed.'], ['Safety first', 'No pesticide doses; confirm treatment with an Agriculture Instructor.'], ['Honest simulation', 'Demo data, simulated AI and dry-run SMS are always labelled.']] },
    preview: { title: 'Look inside', body: 'Sample screens with fictional data.', farmer: 'Farmer dashboard', officer: 'Officer dashboard', sample: 'Sample' },
    team: { title: 'Team Nova', body: 'Team Nova is building this for AI Kasthiram — DevFest Sri Lanka 2026, Sustainability Track.' },
    cta: { title: 'See it from both sides of the field', body: 'Create a demonstration account, or enter with fictional demo access.', farmer: 'Register as a farmer', officer: 'Officer sign in', demo: 'Try the demo' },
  },
  si: {
    nav: { features: 'විශේෂාංග', purpose: 'අපේ අරමුණ', team: 'අපේ කණ්ඩායම', signIn: 'පිවිසෙන්න', start: 'ආරම්භ කරන්න' },
    about: { eyebrow: 'මෙය කුමක්ද', title: 'ශ්‍රී ලංකාව සඳහාම තැනූ දේශගුණික සහ බෝග සහකාරයෙක්', body: 'Growing Resilience Sri Lanka මගින් කුඩා පරිමාණ ගොවීන් සහ කෘෂිකර්ම නිලධාරීන් සම්බන්ධ කරයි; කාලගුණ අවදානම්, බෝග ගැටලු සහ හානි වාර්තා කල්තියා දැක එක්ව ක්‍රියා කිරීමටයි.' },
    challenges: { title: 'ක්ෂේත්‍රයේ අභියෝග', items: [['හදිසි තද වැසි', 'අනතුරු ඇඟවීමක් ක්‍රියාවක් වීමට පෙර කුඹුරු යටවේ හෝ යෙදවුම් සේදී යයි.'], ['ජලය සහ පොහොර නාස්තිය', 'වැස්සට පෙර ජලය හෝ පොහොර යෙදීම මුදල් නාස්ති කර ජල මාර්ග දූෂණය කරයි.'], ['රෝග පරීක්ෂාව ප්‍රමාද වීම', 'කොළ හානිය බොහෝ විට පැතිරීමෙන් පසුව හඳුනාගැනේ.'], ['මන්දගාමී හානි වාර්තා', 'ක්ෂේත්‍රයේ සිට ප්‍රාදේශීය කාර්යාලයට තොරතුරු යාම ප්‍රමාද වේ.']] },
    solution: { title: 'වේදිකාව උදව් වන ආකාරය', body: 'ක්ෂේත්‍රයේ සිට නිලධාරියා දක්වා එකම ප්‍රවාහයක්.', steps: [['දැනගන්න', 'ඔබේ බෝගයට සහ කොට්ඨාසයට සරල භාෂාවෙන් කාලගුණ සහ ක්ෂේත්‍ර මඟපෙන්වීම.'], ['ක්‍රියා කරන්න', 'කෙටි දෛනික කාර්යයන්, සූදානම් වීමේ ලැයිස්තු සහ එක් ස්පර්ශයකින් SOS.'], ['සම්බන්ධීකරණය', 'නිලධාරීන් තම ප්‍රදේශය බලා, වාර්තා ප්‍රමුඛ කර, SMS පණිවිඩ සකසයි.']] },
    direction: { title: 'අප යන දිශාව' },
    farmer: { title: 'ගොවීන් සඳහා', items: [['මගේ ගොවිපළ සහ බෝග', 'වී, මිරිස්, තක්කාලි, කැරට් සහ අර්තාපල් වගා බිම්.'], ['දෛනික කාර්යයන්', 'විනිවිද පෙනෙන බලපෑම් ඇස්තමේන්තුවක් සහිත කුඩා ක්‍රියා.'], ['Plant Doctor සහ Soil Vision', 'සීමා පැහැදිලිව දක්වන ඡායාරූප පාදක මඟපෙන්වීම.'], ['ආපදා සූදානම', 'ලැයිස්තු, SOS සහ හානි වාර්තා.']] },
    officer: { title: 'කෘෂිකර්ම නිලධාරීන් සඳහා', items: [['තමන්ගේ බල ප්‍රදේශය පමණි', 'අනුමත කොට්ඨාසයට සීමා වූ දසුනක්.'], ['ප්‍රාදේශීය චිත්‍රය', 'ගොවීන්, වගා බිම්, බෝග ව්‍යාප්තිය සහ සිතියම.'], ['සහන ප්‍රමුඛතා', 'වාර්තා සමාලෝචනය සහ පසු විපරම් සටහන්.'], ['ප්‍රදේශ ඉලක්ක SMS', 'තෙභාෂා කෙටුම්පත්, dry run ලෙස පෙරදසුන්.']] },
    climate: { title: 'දේශගුණයේ සජීවී චිත්‍රයක්', body: 'අත්හදා බලන්න: කාලගුණය හෝ දවසේ වේලාව වෙනස් කර කුඹුර ප්‍රතිචාර දක්වන අයුරු බලන්න.', weather: 'කාලගුණය', time: 'දවසේ වේලාව', auto: 'ස්වයංක්‍රීයට ආපසු', note: 'මේවා ආදර්ශන (SIMULATED) දසුන් පමණි. අනාවැකියක් නොවේ; කිසිදු අනතුරු ඇඟවීමක් ක්‍රියාත්මක නොකරයි.', w: { sunny: 'අව්ව', windy: 'සුළං', light_rain: 'සිහින් වැස්ස', thunderstorm: 'කුණාටුව' }, t: { morning: 'උදෑසන', midday: 'දහවල්', evening: 'සවස', night: 'රාත්‍රිය' } },
    ai: { title: 'Google AI යොදාගන්නා තැන්', body: 'රූප සහ භාෂාව තේරුම් ගැනීම සැබවින්ම උදව් වන කාර්යවලට Gemini යොදා ගැනීමට සැලසුම් කර ඇත.', items: [['දැකීම', 'කොළ සහ පසෙහි පෙනෙන ලක්ෂණ, අවිනිශ්චිතතාව සමග විස්තර කිරීම.'], ['පැහැදිලි කිරීම', 'තහවුරු කළ තොරතුරු සරල සිංහල, දෙමළ, ඉංග්‍රීසියෙන්.'], ['සහාය', 'වාර්තා කියවා ප්‍රමුඛ කිරීමට නිලධාරීන්ට උදව්. තීරණය මිනිසුන්ගේය.']], status: 'මෙම ආදර්ශනය පෙර සකස් කළ නියැදි පිළිතුරු භාවිතා කරයි. සජීවී AI ඉල්ලීමක් නොකෙරේ.' },
    responsible: { title: 'තිරසාරත්වය සහ වගකිවයුතු AI', items: [['ගණන් අනුමාන නොකෙරේ', 'බලපෑම් අගයන් අක්කරයකට නියත සාධක මත පදනම් වූ ඇස්තමේන්තු ලෙස ලේබල් කෙරේ.'], ['නොදන්නා දේ නොදන්නා ලෙසම', 'අනුමත ක්‍රමයක් නොමැතිව ගංවතුර අවදානම "ඇගයීමට ලක් කර නැත" ලෙස පෙන්වයි.'], ['ආරක්ෂාව පළමුව', 'පළිබෝධනාශක මාත්‍රා නොදෙයි; ප්‍රතිකාර කෘෂිකර්ම උපදේශකගෙන් තහවුරු කරන්න.'], ['අවංක ආදර්ශනය', 'ආදර්ශන දත්ත, අනුකරණ AI සහ dry-run SMS සැමවිට ලේබල් කෙරේ.']] },
    preview: { title: 'ඇතුළත බලන්න', body: 'මනඃකල්පිත දත්ත සහිත නියැදි තිර.', farmer: 'ගොවි පුවරුව', officer: 'නිලධාරී පුවරුව', sample: 'නියැදිය' },
    team: { title: 'Team Nova', body: 'Team Nova මෙය AI Kasthiram — DevFest Sri Lanka 2026, තිරසාරත්ව අංශය සඳහා ගොඩනඟයි.' },
    cta: { title: 'කුඹුරේ දෙපැත්තෙන්ම බලන්න', body: 'ආදර්ශන ගිණුමක් සාදන්න, නැතහොත් මනඃකල්පිත demo access භාවිතා කරන්න.', farmer: 'ගොවියෙකු ලෙස ලියාපදිංචි වන්න', officer: 'නිලධාරී පිවිසුම', demo: 'ආදර්ශනය බලන්න' },
  },
  ta: {
    nav: { features: 'அம்சங்கள்', purpose: 'எங்கள் நோக்கம்', team: 'எங்கள் குழு', signIn: 'உள்நுழை', start: 'தொடங்குங்கள்' },
    about: { eyebrow: 'இது என்ன', title: 'இலங்கைக்காக உருவான காலநிலை மற்றும் பயிர்த் துணை', body: 'Growing Resilience Sri Lanka சிறு விவசாயிகளையும் விவசாய அலுவலர்களையும் இணைக்கிறது; வானிலை அபாயம், பயிர்ப் பிரச்சினை, சேத அறிக்கைகளை முன்கூட்டியே கண்டு இணைந்து செயல்பட.' },
    challenges: { title: 'களத்தில் உள்ள சவால்கள்', items: [['திடீர் கனமழை', 'எச்சரிக்கை செயலாகும் முன் வயல் மூழ்குகிறது அல்லது உள்ளீடுகள் அடித்துச் செல்லப்படுகின்றன.'], ['நீர், உர விரயம்', 'மழைக்கு முன் நீர் பாய்ச்சுவதும் உரமிடுவதும் பண விரயம்; நீர்நிலை மாசு.'], ['தாமதமான பயிர்ப் பரிசோதனை', 'இலைச் சேதம் பரவிய பிறகே கவனிக்கப்படுகிறது.'], ['மெதுவான சேத அறிக்கை', 'வயலிலிருந்து பிரதேச அலுவலகத்திற்கு தகவல் மெதுவாகச் செல்கிறது.']] },
    solution: { title: 'தளம் எவ்வாறு உதவுகிறது', body: 'வயல் முதல் அலுவலர் வரை ஒரே ஓட்டம்.', steps: [['அறிக', 'உங்கள் பயிருக்கும் பிரிவுக்கும் எளிய மொழியில் வழிகாட்டல்.'], ['செயல்படுக', 'சிறு தினசரிப் பணிகள், தயார்நிலைப் பட்டியல்கள், ஒரு தொடுதலில் SOS.'], ['ஒருங்கிணைக்க', 'அலுவலர் தம் பகுதியைப் பார்த்து, அறிக்கைகளை முன்னுரிமைப்படுத்தி, SMS தயாரிக்கிறார்.']] },
    direction: { title: 'நாம் செல்லும் திசை' },
    farmer: { title: 'விவசாயிகளுக்கு', items: [['எனது பண்ணை', 'நெல், மிளகாய், தக்காளி, கேரட், உருளைக்கிழங்கு நிலங்கள்.'], ['தினசரிப் பணிகள்', 'வெளிப்படையான தாக்க மதிப்பீட்டுடன் சிறு செயல்கள்.'], ['Plant Doctor, Soil Vision', 'வரம்புகள் தெளிவாகக் கூறும் படவழி வழிகாட்டல்.'], ['பேரிடர் தயார்நிலை', 'பட்டியல்கள், SOS, சேத அறிக்கைகள்.']] },
    officer: { title: 'விவசாய அலுவலர்களுக்கு', items: [['தம் அதிகார எல்லை மட்டும்', 'அனுமதிக்கப்பட்ட பிரிவுக்குள் மட்டுமான பார்வை.'], ['பிராந்திய நிலை', 'விவசாயிகள், நிலங்கள், பயிர்ப் பரவல், வரைபடம்.'], ['நிவாரண முன்னுரிமை', 'அறிக்கைகளைப் பார்த்து தொடர்நடவடிக்கை பதிவு.'], ['பகுதி இலக்கு SMS', 'மும்மொழி வரைவுகள், dry run முன்னோட்டம்.']] },
    climate: { title: 'காலநிலையின் உயிரோட்டமான காட்சி', body: 'முயற்சியுங்கள்: வானிலையையோ நேரத்தையோ மாற்றி வயல் பதிலளிப்பதைப் பாருங்கள்.', weather: 'வானிலை', time: 'நேரம்', auto: 'தானியங்கிக்குத் திரும்பு', note: 'இவை செயல்விளக்கக் (SIMULATED) காட்சிகள். முன்னறிவிப்பு அல்ல; எச்சரிக்கை எதையும் தூண்டாது.', w: { sunny: 'வெயில்', windy: 'காற்று', light_rain: 'லேசான மழை', thunderstorm: 'புயல்' }, t: { morning: 'காலை', midday: 'நண்பகல்', evening: 'மாலை', night: 'இரவு' } },
    ai: { title: 'Google AI பொருந்தும் இடம்', body: 'படங்களையும் மொழியையும் புரிந்துகொள்வது உண்மையில் உதவும் பணிகளுக்கு Gemini திட்டமிடப்பட்டுள்ளது.', items: [['பார்த்தல்', 'இலை, மண் அம்சங்களை நிச்சயமின்மையுடன் விவரித்தல்.'], ['விளக்குதல்', 'சரிபார்க்கப்பட்ட தகவலை எளிய சிங்களம், தமிழ், ஆங்கிலத்தில்.'], ['உதவுதல்', 'அறிக்கைகளை வாசித்து முன்னுரிமைப்படுத்த உதவி. முடிவு மனிதருடையது.']], status: 'இந்தச் செயல்விளக்கம் முன்தயாரித்த மாதிரிப் பதில்களைப் பயன்படுத்துகிறது. நேரடி AI கோரிக்கை இல்லை.' },
    responsible: { title: 'நிலைத்தன்மையும் பொறுப்பான AI-யும்', items: [['எண்கள் ஊகிக்கப்படுவதில்லை', 'தாக்க அளவுகள் ஏக்கருக்கான நிலையான காரணிகளிலிருந்து பெற்ற மதிப்பீடுகள்.'], ['தெரியாதது தெரியாததாகவே', 'அங்கீகரிக்கப்பட்ட முறை இல்லாதபோது வெள்ள அபாயம் "மதிப்பிடப்படவில்லை".'], ['பாதுகாப்பு முதலில்', 'பூச்சிக்கொல்லி அளவுகள் இல்லை; விவசாய போதனாசிரியரிடம் உறுதிப்படுத்தவும்.'], ['நேர்மையான செயல்விளக்கம்', 'மாதிரித் தரவு, போலச்செய்த AI, dry-run SMS எப்போதும் குறிக்கப்படும்.']] },
    preview: { title: 'உள்ளே பாருங்கள்', body: 'கற்பனைத் தரவுடன் மாதிரித் திரைகள்.', farmer: 'விவசாயி பலகை', officer: 'அலுவலர் பலகை', sample: 'மாதிரி' },
    team: { title: 'Team Nova', body: 'AI Kasthiram — DevFest Sri Lanka 2026 நிலைத்தன்மைப் பிரிவுக்காக Team Nova இதை உருவாக்குகிறது.' },
    cta: { title: 'வயலின் இரு பக்கத்திலிருந்தும் பாருங்கள்', body: 'செயல்விளக்கக் கணக்கு உருவாக்குங்கள் அல்லது demo access பயன்படுத்துங்கள்.', farmer: 'விவசாயியாகப் பதிவு', officer: 'அலுவலர் உள்நுழைவு', demo: 'செயல்விளக்கம்' },
  },
};
