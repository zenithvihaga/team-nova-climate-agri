import type { DictationError } from '../hooks/useSpeechDictation';
import type { LangCode } from './translations';

/** Voice-input (speech-to-text) wording for the AI assistant. Provisional translations: native review required. */
export interface VoiceStrings {
  start: string;
  stop: string;
  starting: string;
  listening: string;
  tapToStop: string;
  placeholder: string;
  review: string;
  dismiss: string;
  errors: Record<DictationError, string>;
}

export const VOICE_TEXT: Record<LangCode, VoiceStrings> = {
  en: {
    start: 'Start voice input',
    stop: 'Stop voice input',
    starting: 'Starting microphone… allow access if your browser asks.',
    listening: 'Listening… speak now',
    tapToStop: 'Tap the mic again to stop',
    placeholder: 'Listening… speak now',
    review: 'Voice text added. Check or edit it, then press Send.',
    dismiss: 'Dismiss message',
    errors: {
      unsupported: "Voice input isn't supported in this browser. Use Chrome or Edge, or type your question.",
      insecure: 'Voice input needs a secure (https) connection. Please type your question.',
      'not-allowed':
        'Microphone access is blocked. Allow the microphone for this site (lock icon in the address bar), then tap the mic again.',
      'service-not-allowed': "This browser's speech service is turned off or unavailable. Please type your question.",
      'audio-capture': 'No microphone was found. Check that one is connected and not in use by another app.',
      network: 'Voice recognition needs an internet connection. Check your connection or type your question.',
      'no-speech': 'No speech was heard. Tap the mic and try again.',
      'language-not-supported':
        "This browser can't recognise speech in the selected language. Please type your question.",
      failed: "Couldn't capture your voice. Please try again or type your question.",
    },
  },
  si: {
    start: 'හඬ ආදානය අරඹන්න',
    stop: 'හඬ ආදානය නවත්වන්න',
    starting: 'මයික්‍රෆෝනය ආරම්භ වෙමින්… බ්‍රව්සරය අසන්නේ නම් අවසර දෙන්න.',
    listening: 'සවන් දෙමින්… දැන් කථා කරන්න',
    tapToStop: 'නැවැත්වීමට mic බොත්තම නැවත ඔබන්න',
    placeholder: 'සවන් දෙමින්… දැන් කථා කරන්න',
    review: 'හඬ පෙළ එක් කළා. එය පරීක්ෂා කර හෝ සංස්කරණය කර Send ඔබන්න.',
    dismiss: 'පණිවිඩය වසන්න',
    errors: {
      unsupported: 'මෙම බ්‍රව්සරයේ හඬ ආදානය සහාය නොදක්වයි. Chrome හෝ Edge භාවිත කරන්න, නැතහොත් ප්‍රශ්නය ටයිප් කරන්න.',
      insecure: 'හඬ ආදානයට ආරක්ෂිත (https) සම්බන්ධතාවක් අවශ්‍යයි. කරුණාකර ප්‍රශ්නය ටයිප් කරන්න.',
      'not-allowed':
        'මයික්‍රෆෝනයට ප්‍රවේශය අවහිර කර ඇත. ලිපින තීරුවේ අගුළු සලකුණෙන් මෙම අඩවියට මයික්‍රෆෝනය ඉඩ දී නැවත mic බොත්තම ඔබන්න.',
      'service-not-allowed': 'මෙම බ්‍රව්සරයේ කථන සේවාව අක්‍රිය හෝ නොමැත. කරුණාකර ප්‍රශ්නය ටයිප් කරන්න.',
      'audio-capture': 'මයික්‍රෆෝනයක් හමු නොවීය. එය සම්බන්ධ කර ඇති බවත් වෙනත් යෙදුමක් භාවිත නොකරන බවත් පරීක්ෂා කරන්න.',
      network: 'හඬ හඳුනාගැනීමට අන්තර්ජාල සම්බන්ධතාවක් අවශ්‍යයි. සම්බන්ධතාව පරීක්ෂා කරන්න, නැතහොත් ප්‍රශ්නය ටයිප් කරන්න.',
      'no-speech': 'කථනයක් ඇසුණේ නැත. mic බොත්තම ඔබා නැවත උත්සාහ කරන්න.',
      'language-not-supported': 'තෝරාගත් භාෂාවෙන් කථනය හඳුනාගැනීමට මෙම බ්‍රව්සරයට නොහැක. කරුණාකර ප්‍රශ්නය ටයිප් කරන්න.',
      failed: 'ඔබේ හඬ ලබාගත නොහැකි විය. නැවත උත්සාහ කරන්න, නැතහොත් ප්‍රශ්නය ටයිප් කරන්න.',
    },
  },
  ta: {
    start: 'குரல் உள்ளீட்டைத் தொடங்கு',
    stop: 'குரல் உள்ளீட்டை நிறுத்து',
    starting: 'மைக்ரோஃபோன் தொடங்குகிறது… உலாவி கேட்டால் அனுமதி வழங்கவும்.',
    listening: 'கேட்கிறது… இப்போது பேசவும்',
    tapToStop: 'நிறுத்த mic ஐ மீண்டும் அழுத்தவும்',
    placeholder: 'கேட்கிறது… இப்போது பேசவும்',
    review: 'குரல் உரை சேர்க்கப்பட்டது. சரிபார்த்து அல்லது திருத்தி Send ஐ அழுத்தவும்.',
    dismiss: 'செய்தியை மூடு',
    errors: {
      unsupported: 'இந்த உலாவியில் குரல் உள்ளீடு ஆதரிக்கப்படவில்லை. Chrome அல்லது Edge பயன்படுத்தவும், அல்லது கேள்வியைத் தட்டச்சு செய்யவும்.',
      insecure: 'குரல் உள்ளீட்டுக்குப் பாதுகாப்பான (https) இணைப்பு தேவை. கேள்வியைத் தட்டச்சு செய்யவும்.',
      'not-allowed':
        'மைக்ரோஃபோன் அணுகல் தடுக்கப்பட்டுள்ளது. முகவரிப் பட்டையிலுள்ள பூட்டுக் குறியில் இந்தத் தளத்துக்கு மைக்ரோஃபோனை அனுமதித்து, மீண்டும் mic ஐ அழுத்தவும்.',
      'service-not-allowed': 'இந்த உலாவியின் பேச்சுச் சேவை முடக்கப்பட்டுள்ளது அல்லது கிடைக்கவில்லை. கேள்வியைத் தட்டச்சு செய்யவும்.',
      'audio-capture': 'மைக்ரோஃபோன் எதுவும் கிடைக்கவில்லை. அது இணைக்கப்பட்டுள்ளதா, வேறு செயலி பயன்படுத்தவில்லையா எனச் சரிபார்க்கவும்.',
      network: 'குரல் அறிதலுக்கு இணைய இணைப்பு தேவை. இணைப்பைச் சரிபார்க்கவும் அல்லது கேள்வியைத் தட்டச்சு செய்யவும்.',
      'no-speech': 'பேச்சு எதுவும் கேட்கவில்லை. mic ஐ அழுத்தி மீண்டும் முயற்சிக்கவும்.',
      'language-not-supported': 'தேர்ந்தெடுத்த மொழியில் பேச்சை இந்த உலாவியால் அறிய முடியாது. கேள்வியைத் தட்டச்சு செய்யவும்.',
      failed: 'உங்கள் குரலைப் பெற முடியவில்லை. மீண்டும் முயற்சிக்கவும் அல்லது கேள்வியைத் தட்டச்சு செய்யவும்.',
    },
  },
};
