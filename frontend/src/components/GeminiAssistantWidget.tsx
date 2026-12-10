import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronUp,
  GripVertical,
  Maximize2,
  MessageCircle,
  Mic,
  Minimize2,
  Minus,
  RotateCcw,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { useEnvironment } from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { useSpeechDictation } from '../hooks/useSpeechDictation';
import { VOICE_TEXT } from '../i18n/voice';
import { ApiError, apiRequest, IS_LIVE_API } from '../lib/apiClient';
import { NOVA_SPRINGS } from '../styles/designTokens';
import { AuthUser } from '../types/app';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  source?: string;
  /** True only for a reply generated live by Gemini through POST /api/ai/chat. */
  live?: boolean;
}

interface ChatContext {
  role: string;
  location: string;
  crop: string;
  growth_stage: string;
  weather_summary: string;
}

/** normal = default floating window; expanded = large right-docked workspace; minimized = docked pill. */
type WindowMode = 'normal' | 'expanded' | 'minimized';
type OpenSize = Exclude<WindowMode, 'minimized'>;

// Size and position changes glide on the app's standard easing curve.
const RESIZE_MOTION = 'duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]';

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Existing simulated reply: used when VITE_API_LIVE is off or the backend cannot be reached. */
async function simulatedReply(message: string, language: string, context: ChatContext): Promise<ChatMessage> {
  const res = await apiRequest<{ source_mode: string; model: string; reply: string }>('/api/ai/assistant', {
    method: 'POST',
    body: JSON.stringify({ message, language, context }),
  });
  return { role: 'assistant', text: res.reply, source: `SIMULATED · ${res.model}` };
}

async function liveReply(message: string, language: string, context: ChatContext): Promise<ChatMessage> {
  const res = await apiRequest<{ reply: string; mode: 'live' | 'fallback' }>('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ message, language, context }),
  });
  return res.mode === 'live'
    ? { role: 'assistant', text: res.reply, source: 'LIVE · Gemini AI', live: true }
    : { role: 'assistant', text: res.reply, source: 'Team Nova Advisory · live AI unavailable' };
}

const POS_STORAGE_KEY = 'team_nova_ai_bubble_pos_v1';

interface BubblePos {
  x: number;
  y: number;
}

function getDefaultPos(): BubblePos {
  if (typeof window === 'undefined') return { x: 24, y: 24 };
  const isDesktop = window.innerWidth >= 1024;
  return {
    x: window.innerWidth - (isDesktop ? 212 : 72),
    y: window.innerHeight - (isDesktop ? 84 : 136),
  };
}

function clampBubblePos(pos: BubblePos): BubblePos {
  if (typeof window === 'undefined') return pos;
  const isMobile = window.innerWidth < 1024;
  const maxX = Math.max(12, window.innerWidth - (isMobile ? 64 : 204));
  const minY = 68;
  const maxY = Math.max(minY, window.innerHeight - (isMobile ? 132 : 76));
  return {
    x: Math.min(Math.max(12, pos.x), maxX),
    y: Math.min(Math.max(minY, pos.y), maxY),
  };
}

export const GeminiAssistantWidget: React.FC<{ user: AuthUser | null }> = ({ user }) => {
  const { t, lang, speakText } = useLanguage();
  const { crop, weather, season } = useEnvironment();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  // Inline notice under the chat (speech playback or voice input), never a silent failure.
  const [speechNotice, setSpeechNotice] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const voiceText = VOICE_TEXT[lang];
  const dictation = useSpeechDictation({
    lang,
    onText: setInput,
    onFinish: (captured) => {
      if (!captured) return;
      setSpeechNotice({ tone: 'info', text: VOICE_TEXT[lang].review });
      // Hand the text back for review; on touch screens this would pop the keyboard, so skip it there.
      if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true });
    },
  });
  const { stop: stopDictation } = dictation;
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Ask any farming, weather-timing, or crop protection question in English, Sinhala (සිංහල), Tamil (தமிழ்), or code-mixed text.',
    },
  ]);

  const [windowMode, setWindowMode] = useState<WindowMode>('normal');
  const [unread, setUnread] = useState(false);
  // Size to return to from the pill; the mode mirror lets async replies see the current mode.
  const restoreSizeRef = useRef<OpenSize>('normal');
  const windowModeRef = useRef<WindowMode>('normal');
  const focusNextRef = useRef<'window' | 'pill' | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const minimizeBtnRef = useRef<HTMLButtonElement>(null);
  const pillRestoreRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const expanded = windowMode === 'expanded';
  const panelVisible = open && windowMode !== 'minimized';

  const [pos, setPos] = useState<BubblePos>(() => {
    try {
      const raw = window.localStorage.getItem(POS_STORAGE_KEY);
      if (raw) return clampBubblePos(JSON.parse(raw) as BubblePos);
    } catch {
      // ignore storage errors
    }
    return getDefaultPos();
  });
  const [isDragging, setIsDragging] = useState(false);
  const launcherRef = useRef<HTMLDivElement>(null);
  const [overflowShift, setOverflowShift] = useState(0);

  useEffect(() => {
    const fit = () => {
      const width = launcherRef.current?.offsetWidth ?? 0;
      setOverflowShift(width ? Math.max(0, pos.x + width - (window.innerWidth - 12)) : 0);
    };
    fit();
    document.fonts?.ready.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [pos.x, lang, open]);
  const dragState = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0, moved: false });

  useEffect(() => {
    const onResize = () => setPos((p) => clampBubblePos(p));
    const onKeyDown = (e: KeyboardEvent) => {
      // The minimized pill never blocks the page, so Escape leaves it alone.
      if (e.key === 'Escape' && open && windowMode !== 'minimized') setOpen(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, windowMode]);

  useEffect(() => {
    windowModeRef.current = windowMode;
  }, [windowMode]);

  // Closing or minimizing the window ends voice input; words already heard stay in the box.
  useEffect(() => {
    if (!panelVisible) stopDictation();
  }, [panelVisible, stopDictation]);

  // Show the latest message when a reply lands and whenever the window (re)appears.
  useEffect(() => {
    if (!panelVisible) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading, panelVisible]);

  // Keyboard focus follows the control that replaced the one just pressed (window <-> pill).
  useEffect(() => {
    const target = focusNextRef.current;
    if (!target) return;
    focusNextRef.current = null;
    const frame = requestAnimationFrame(() => {
      (target === 'pill' ? pillRestoreRef.current : minimizeBtnRef.current)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [windowMode]);

  const minimizeWindow = () => {
    if (windowMode !== 'minimized') restoreSizeRef.current = windowMode;
    focusNextRef.current = 'pill';
    setWindowMode('minimized');
  };

  const restoreWindow = (size: OpenSize = restoreSizeRef.current) => {
    focusNextRef.current = 'window';
    setUnread(false);
    setWindowMode(size);
  };

  const toggleExpanded = () => setWindowMode((m) => (m === 'expanded' ? 'normal' : 'expanded'));

  const closeWindow = () => {
    setOpen(false);
    setUnread(false);
    // Reopening from the launcher shows the window at its last size, never the pill.
    setWindowMode((m) => (m === 'minimized' ? restoreSizeRef.current : m));
  };

  // A reply that lands while the window is minimized lights the pill's unread dot.
  const appendAssistant = (message: ChatMessage) => {
    setMessages((prev) => [...prev, message]);
    if (windowModeRef.current === 'minimized') setUnread(true);
  };

  const savePosition = (next: BubblePos) => {
    try {
      window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const snapToEdge = (current: BubblePos): BubblePos => {
    if (typeof window === 'undefined') return current;
    const isMobile = window.innerWidth < 1024;
    const buttonWidth = isMobile ? 56 : 188;
    const mid = window.innerWidth / 2;
    const snappedX =
      current.x + buttonWidth / 2 < mid
        ? 16
        : Math.max(16, window.innerWidth - buttonWidth - 16);
    const clamped = clampBubblePos({ x: snappedX, y: current.y });
    savePosition(clamped);
    return clamped;
  };

  const handlePointerDown = (clientX: number, clientY: number) => {
    dragState.current = {
      active: true,
      startX: clientX,
      startY: clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
    setIsDragging(true);
  };

  useEffect(() => {
    const handleMove = (clientX: number, clientY: number) => {
      if (!dragState.current.active) return;
      const dx = clientX - dragState.current.startX;
      const dy = clientY - dragState.current.startY;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        dragState.current.moved = true;
      }
      setPos(
        clampBubblePos({
          x: dragState.current.origX + dx,
          y: dragState.current.origY + dy,
        })
      );
    };

    const handleEnd = () => {
      if (!dragState.current.active) return;
      const didMove = dragState.current.moved;
      dragState.current.active = false;
      setIsDragging(false);
      if (didMove) {
        setPos((cur) => snapToEdge(cur));
      } else {
        setOpen(true);
      }
    };

    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (dragState.current.active && e.touches[0]) {
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', handleEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, []);

  const resetPosition = () => {
    const def = clampBubblePos(getDefaultPos());
    setPos(def);
    savePosition(def);
  };

  const sendMessage = async (textToSend?: string) => {
    const q = (textToSend ?? input).trim();
    if (!q || loading) return;
    // Sending ends dictation first so late speech results cannot refill the cleared box.
    dictation.cancel();
    dictation.clearError();
    setInput('');
    setSpeechNotice(null);
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    const context: ChatContext = {
      role: user?.role || 'visitor',
      location: user ? `${user.ds_division_id}, ${user.district_id}` : 'Sri Lanka Pilot',
      crop,
      growth_stage: `${season} Season`,
      weather_summary: `Current visual scenario: ${weather}`,
    };
    try {
      let reply: ChatMessage;
      if (IS_LIVE_API && !isOffline()) {
        try {
          reply = await liveReply(q, lang, context);
        } catch (err) {
          // Only an unreachable backend drops to the simulated reply; real API errors are shown.
          if (!(err instanceof ApiError && err.status === 0)) throw err;
          reply = await simulatedReply(q, lang, context);
        }
      } else {
        reply = await simulatedReply(q, lang, context);
      }
      appendAssistant(reply);
    } catch (err) {
      appendAssistant({
        role: 'assistant',
        text: `Assistant unavailable: ${(err as Error).message}`,
      });
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceInput = () => {
    if (dictation.active) {
      dictation.stop();
      return;
    }
    setSpeechNotice(null);
    dictation.start(input);
  };

  // Typing takes over from dictation: stop listening and keep exactly what is in the box.
  const onInputChange = (value: string) => {
    if (dictation.active) dictation.cancel();
    setInput(value);
  };

  const notice = dictation.error
    ? { tone: 'error' as const, text: voiceText.errors[dictation.error] }
    : speechNotice;

  const launcherNode = open ? null : (
    <div
      ref={launcherRef}
      className="nova-assistant-launcher no-print fixed z-40 w-max touch-none select-none"
      style={{
        left: `${pos.x - overflowShift}px`,
        top: `${pos.y}px`,
        transition: isDragging ? 'none' : 'left 280ms cubic-bezier(0.22, 1, 0.36, 1), top 280ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <button
        type="button"
        onMouseDown={(e) => handlePointerDown(e.clientX, e.clientY)}
        onTouchStart={(e) => {
          if (e.touches[0]) handlePointerDown(e.touches[0].clientX, e.touches[0].clientY);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-label={`${t('ask_nova')} (Drag to reposition)`}
        title="Click to ask Team Nova AI or drag to reposition"
        className={`nova-glass-surface-elevated nova-light-adapt flex min-h-13 items-center gap-2 rounded-2xl border border-white/25 bg-[#082D24]/90 px-3.5 py-3 text-sm font-semibold text-[#F4F2E8] shadow-[0_20px_50px_-10px_rgba(0,0,0,0.75)] backdrop-blur-2xl transition ${
          isDragging ? 'scale-105 cursor-grabbing border-[#83B85C]' : 'hover:-translate-y-1 hover:border-[#83B85C]/70 hover:bg-[#168B61]/90 cursor-grab'
        }`}
      >
        <GripVertical className="hidden lg:inline h-3.5 w-3.5 text-white/45" />
        <MessageCircle className="h-5 w-5 text-[#D8B45A] shrink-0" />
        <span className="hidden lg:inline whitespace-nowrap">{t('ask_nova')}</span>
      </button>
    </div>
  );

  return (
    <>
      {launcherNode}

      <AnimatePresence>
        {panelVisible && (
          <motion.div
            key="assistant-window"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.97 }}
            transition={NOVA_SPRINGS.gentle}
            style={{ transformOrigin: '100% 100%' }}
            className={`no-print fixed z-50 transition-[left,right,bottom] ${RESIZE_MOTION} ${
              expanded
                ? 'inset-x-2 bottom-2 sm:inset-x-auto sm:bottom-6 sm:right-6'
                : 'inset-x-3 bottom-20 sm:inset-x-auto sm:bottom-6 sm:right-6'
            }`}
          >
            <div
              role="dialog"
              aria-labelledby={titleId}
              className={`nova-assistant-window nova-glass-surface-elevated nova-light-adapt flex w-full flex-col overflow-hidden rounded-2xl border border-white/22 bg-[#061814]/96 text-[#F4F2E8] shadow-[0_28px_70px_-14px_rgba(0,0,0,0.85)] backdrop-blur-2xl transition-[width,height] ${RESIZE_MOTION} ${
                expanded
                  ? 'h-[calc(100dvh_-_1rem)] sm:h-[min(78vh,700px)] sm:w-[min(820px,calc(100vw_-_3rem))]'
                  : 'h-[min(74vh,490px)] sm:w-[395px]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/12 px-4 py-3">
                <div className="min-w-0">
                  <p id={titleId} className="font-display text-sm font-bold leading-tight">Team Nova AI Assistant</p>
                  <p className="truncate text-[11px] text-[#83B85C]">
                    Context: {crop} · {weather.replace(/_/g, ' ')} · {lang.toUpperCase()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    ref={minimizeBtnRef}
                    type="button"
                    onClick={minimizeWindow}
                    title="Minimize to a small bar (chat is kept)"
                    aria-label="Minimize AI Assistant"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-[#F4F2E8]/75 hover:bg-white/10"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleExpanded}
                    title={expanded ? 'Restore the normal window size' : 'Expand to a larger window'}
                    aria-label={expanded ? 'Restore AI Assistant size' : 'Expand AI Assistant'}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-[#F4F2E8]/75 hover:bg-white/10"
                  >
                    {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={resetPosition}
                    title="Reset floating bubble position"
                    aria-label="Reset bubble position"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-[#F4F2E8]/70 hover:bg-white/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={closeWindow}
                    aria-label="Close AI Assistant"
                    className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div ref={listRef} className={`nova-scroll flex-1 overflow-y-auto text-sm ${expanded ? 'px-4 py-5 sm:px-8' : 'p-4'}`}>
                {/* Expanded mode keeps a comfortable reading width for long advisory replies. */}
                <div className={`space-y-3 ${expanded ? 'mx-auto max-w-3xl' : ''}`}>
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl p-3 ${
                        m.role === 'user'
                          ? `${expanded ? 'ml-12 sm:ml-24' : 'ml-8'} bg-[#168B61]/30 border border-[#168B61]/40`
                          : `${expanded ? 'mr-6 sm:mr-16' : 'mr-4'} bg-white/8 border border-white/10`
                      }`}
                    >
                      <p className={`whitespace-pre-line leading-relaxed ${expanded ? 'text-sm' : 'text-xs sm:text-sm'}`}>{m.text}</p>
                      {m.role === 'assistant' && (
                        <div className="mt-2 flex items-center justify-between text-[11px] text-[#F4F2E8]/60">
                          {m.live ? (
                            <span className="nova-live-badge inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#83B85C]" />
                              {m.source}
                            </span>
                          ) : (
                            <span>{m.source || 'Team Nova Advisory'}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const res = speakText(m.text);
                              if (!res.supported) setSpeechNotice({ tone: 'error', text: res.message });
                            }}
                            className="inline-flex items-center gap-1 hover:underline"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            <span>Listen</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {loading && (
                    <p className="text-xs text-[#D8B45A]">
                      {IS_LIVE_API ? 'Asking Team Nova AI…' : 'Preparing demonstration answer…'}
                    </p>
                  )}
                </div>
              </div>

              {(dictation.active || notice) && (
                <div className={`border-t border-white/12 px-3 pt-2.5 ${expanded ? 'sm:px-5' : ''}`}>
                  {dictation.active ? (
                    <p
                      role="status"
                      aria-live="polite"
                      data-testid="voice-status"
                      className="nova-voice-status flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold"
                    >
                      <span className="relative inline-flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                        <span className="nova-voice-ping absolute inline-flex h-full w-full rounded-full" />
                        <span className="nova-voice-dot relative inline-flex h-2.5 w-2.5 rounded-full" />
                      </span>
                      <span>{dictation.status === 'starting' ? voiceText.starting : voiceText.listening}</span>
                      {dictation.locale && (
                        <span className="font-mono-tabular text-[10px] font-medium opacity-75">{dictation.locale}</span>
                      )}
                      <span className="ml-auto text-[11px] font-normal opacity-80">{voiceText.tapToStop}</span>
                    </p>
                  ) : (
                    notice && (
                      <div
                        role={notice.tone === 'error' ? 'alert' : 'status'}
                        data-testid="voice-notice"
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                          notice.tone === 'error' ? 'nova-voice-notice-error' : 'nova-voice-notice-info'
                        }`}
                      >
                        <p className="min-w-0 flex-1">{notice.text}</p>
                        <button
                          type="button"
                          onClick={() => {
                            dictation.clearError();
                            setSpeechNotice(null);
                          }}
                          aria-label={voiceText.dismiss}
                          className="-m-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-80 hover:opacity-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className={`flex gap-2 p-3 ${dictation.active || notice ? 'pt-2.5' : 'border-t border-white/12'} ${expanded ? 'items-end sm:px-5 sm:py-4' : 'items-center'}`}
              >
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  aria-label={dictation.active ? voiceText.stop : voiceText.start}
                  aria-pressed={dictation.active}
                  title={dictation.active ? voiceText.tapToStop : voiceText.start}
                  className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    dictation.active
                      ? 'nova-mic-live'
                      : 'border-white/15 bg-white/5 text-[#F4F2E8]/80 hover:bg-white/10'
                  }`}
                >
                  {dictation.active && (
                    <span aria-hidden="true" className="nova-mic-ring pointer-events-none absolute inset-0 rounded-xl" />
                  )}
                  <Mic className="relative h-4 w-4" />
                </button>
                {expanded ? (
                  <textarea
                    ref={(el) => {
                      inputRef.current = el;
                    }}
                    value={input}
                    onChange={(e) => onInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      // Enter sends and Shift+Enter adds a line; never send mid-composition (Sinhala/Tamil IMEs).
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    rows={3}
                    enterKeyHint="send"
                    aria-label="Question for Team Nova AI"
                    placeholder={
                      dictation.active
                        ? voiceText.placeholder
                        : 'Ask in EN / සිං / தமிழ்... (Enter to send, Shift+Enter for a new line)'
                    }
                    className={`nova-input nova-scroll max-h-40 min-h-11 flex-1 resize-none rounded-xl border border-white/15 bg-black/35 px-3 py-2.5 text-sm leading-relaxed text-white ${
                      dictation.active ? 'nova-input-dictating' : ''
                    }`}
                  />
                ) : (
                  <input
                    ref={(el) => {
                      inputRef.current = el;
                    }}
                    type="text"
                    value={input}
                    onChange={(e) => onInputChange(e.target.value)}
                    aria-label="Question for Team Nova AI"
                    placeholder={dictation.active ? voiceText.placeholder : 'Ask in EN / සිං / தமிழ்...'}
                    className={`nova-input min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white ${
                      dictation.active ? 'nova-input-dictating' : ''
                    }`}
                  />
                )}
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send question"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#168B61] text-white disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </motion.div>
        )}

        {open && windowMode === 'minimized' && (
          <motion.div
            key="assistant-pill"
            initial={{ opacity: 0, y: 14, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.94 }}
            transition={NOVA_SPRINGS.popover}
            style={{ transformOrigin: '100% 100%' }}
            className="nova-assistant-launcher no-print fixed bottom-20 right-3 z-50 sm:bottom-6 sm:right-6"
          >
            <div
              role="group"
              aria-label="Team Nova AI Assistant (minimized)"
              className="nova-assistant-window nova-glass-surface-elevated nova-light-adapt flex max-w-[calc(100vw_-_1.5rem)] items-center gap-1 rounded-2xl border border-white/22 bg-[#061814]/96 p-1.5 text-[#F4F2E8] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] backdrop-blur-2xl"
            >
              <button
                ref={pillRestoreRef}
                type="button"
                onClick={() => restoreWindow()}
                title="Restore the assistant window"
                aria-label={unread ? 'Restore AI Assistant (new reply)' : 'Restore AI Assistant'}
                className="flex min-h-10 min-w-0 items-center gap-2 rounded-xl px-2.5 text-left hover:bg-white/10"
              >
                <span className="relative shrink-0">
                  <MessageCircle className="h-4 w-4 text-[#D8B45A]" />
                  {(unread || loading) && (
                    <span
                      aria-hidden="true"
                      className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ${unread ? 'bg-[#83B85C]' : 'animate-pulse bg-[#D8B45A]'}`}
                    />
                  )}
                </span>
                <span className="truncate font-display text-sm font-bold">Team Nova AI Assistant</span>
                <ChevronUp className="h-4 w-4 shrink-0 text-[#F4F2E8]/60" />
              </button>
              <button
                type="button"
                onClick={() => restoreWindow('expanded')}
                title="Expand to a larger window"
                aria-label="Expand AI Assistant"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#F4F2E8]/75 hover:bg-white/10"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={closeWindow}
                title="Close"
                aria-label="Close AI Assistant"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
