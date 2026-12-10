import { useCallback, useEffect, useRef, useState } from 'react';
import type { LangCode } from '../i18n/translations';

/**
 * Speech-to-text for text boxes, built on the Web Speech API
 * (window.SpeechRecognition, or webkitSpeechRecognition in Chrome, Edge and Safari).
 *
 * - One session at a time; a second call to stop() ends it cleanly.
 * - Interim words are streamed into the box while the person speaks.
 * - Text typed before dictation is kept; speech is appended to it.
 * - Nothing is sent automatically: the text stays in the box for review.
 * - Every failure becomes an error code the UI can explain; none are silent.
 */

export type DictationStatus = 'idle' | 'starting' | 'listening';

export type DictationError =
  | 'unsupported'
  | 'insecure'
  | 'not-allowed'
  | 'service-not-allowed'
  | 'audio-capture'
  | 'network'
  | 'no-speech'
  | 'language-not-supported'
  | 'failed';

/** Recognition locales per UI language, best first; later ones are tried only if a browser rejects a language. */
export const DICTATION_LOCALES: Record<LangCode, readonly string[]> = {
  en: ['en-US', 'en-GB'],
  si: ['si-LK'],
  ta: ['ta-LK', 'ta-IN'],
};

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: RecognitionAlternative | undefined;
}
interface RecognitionResultEvent {
  readonly results: { readonly length: number; [index: number]: RecognitionResult | undefined };
}
interface RecognitionErrorEvent {
  readonly error: string;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const isDictationSupported = () => recognitionCtor() !== null;

const KNOWN_ERRORS: ReadonlySet<string> = new Set([
  'not-allowed',
  'service-not-allowed',
  'audio-capture',
  'network',
  'no-speech',
  'language-not-supported',
]);

/** Appends recognised speech to the text that was already in the box. */
export function joinDictation(base: string, speech: string): string {
  const said = speech.replace(/\s+/g, ' ').trim();
  if (!said) return base;
  if (!base.trim()) return said;
  return /\s$/.test(base) ? `${base}${said}` : `${base} ${said}`;
}

// Some engines never fire "end" after stop(); release the microphone and the UI anyway.
const STOP_GRACE_MS = 2500;

export function useSpeechDictation({
  lang,
  onText,
  onFinish,
}: {
  lang: LangCode;
  /** Receives the whole box value: the text typed before dictation plus the speech so far. */
  onText: (text: string) => void;
  /** Called when a session ends; `captured` is true if any speech was recognised. */
  onFinish?: (captured: boolean) => void;
}) {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [error, setError] = useState<DictationError | null>(null);
  const [locale, setLocale] = useState<string | null>(null);

  const recognitionRef = useRef<Recognition | null>(null);
  // Every session gets a number; events from an older (stopped or cancelled) session are ignored.
  const sessionRef = useRef(0);
  const stoppedSessionRef = useRef(-1);
  const graceTimerRef = useRef<number | undefined>(undefined);
  const onTextRef = useRef(onText);
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onTextRef.current = onText;
    onFinishRef.current = onFinish;
  });

  const release = useCallback((session: number) => {
    if (session !== sessionRef.current) return;
    window.clearTimeout(graceTimerRef.current);
    recognitionRef.current = null;
    setStatus('idle');
  }, []);

  /** Ends the session now and drops any late results (used before sending or when typing takes over). */
  const cancel = useCallback(() => {
    const recognition = recognitionRef.current;
    sessionRef.current += 1;
    window.clearTimeout(graceTimerRef.current);
    recognitionRef.current = null;
    setStatus('idle');
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        // Already ended.
      }
    }
  }, []);

  /** Starts listening; `baseText` is what the box holds now and is kept in front of the speech. */
  const start = useCallback(
    (baseText: string) => {
      setError(null);
      const Ctor = recognitionCtor();
      if (!Ctor) {
        setError('unsupported');
        return;
      }
      if (window.isSecureContext === false) {
        // Browsers only open the microphone on https:// or localhost.
        setError('insecure');
        return;
      }
      cancel();
      const locales = DICTATION_LOCALES[lang];

      const run = (localeIndex: number) => {
        const session = (sessionRef.current += 1);
        const recognition = new Ctor();
        let retryNextLocale = false;
        let captured = false;

        recognition.lang = locales[localeIndex];
        recognition.interimResults = true;
        recognition.continuous = false; // ends by itself when the speaker pauses
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          if (session === sessionRef.current) setStatus('listening');
        };
        recognition.onresult = (event) => {
          if (session !== sessionRef.current) return;
          // Rebuild from every result so repeated events never duplicate words.
          let speech = '';
          for (let i = 0; i < event.results.length; i += 1) {
            speech += event.results[i]?.[0]?.transcript ?? '';
          }
          if (speech.trim()) captured = true;
          onTextRef.current(joinDictation(baseText, speech));
        };
        recognition.onerror = (event) => {
          if (session !== sessionRef.current) return;
          const code = event.error;
          if (code === 'language-not-supported' && localeIndex + 1 < locales.length) {
            retryNextLocale = true;
            return;
          }
          // Stopping on purpose is not an error, even if nothing was said.
          if (code === 'aborted' || (code === 'no-speech' && stoppedSessionRef.current === session)) return;
          setError(KNOWN_ERRORS.has(code) ? (code as DictationError) : 'failed');
        };
        recognition.onend = () => {
          if (session !== sessionRef.current) return;
          if (retryNextLocale) {
            run(localeIndex + 1);
            return;
          }
          release(session);
          onFinishRef.current?.(captured);
        };

        // Held in a ref for the whole session: an unreferenced recognizer can be garbage
        // collected mid-sentence in Chrome, which silently stops all events.
        recognitionRef.current = recognition;
        setLocale(recognition.lang);
        setStatus('starting');
        try {
          recognition.start();
        } catch {
          release(session);
          setError('failed');
        }
      };

      run(0);
    },
    [cancel, lang, release]
  );

  /** Stops listening; words already heard are finalised and kept in the box. */
  const stop = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    const session = sessionRef.current;
    stoppedSessionRef.current = session;
    try {
      recognition.stop();
    } catch {
      // Already ended.
    }
    window.clearTimeout(graceTimerRef.current);
    graceTimerRef.current = window.setTimeout(() => {
      if (recognitionRef.current !== recognition) return;
      try {
        recognition.abort();
      } catch {
        // Already ended.
      }
      release(session);
    }, STOP_GRACE_MS);
  }, [release]);

  const clearError = useCallback(() => setError(null), []);

  // A language switch or unmount ends the session and frees the microphone.
  useEffect(() => cancel, [lang, cancel]);

  return { status, active: status !== 'idle', error, locale, start, stop, cancel, clearError };
}
