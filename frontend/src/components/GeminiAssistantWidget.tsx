import React, { useEffect, useRef, useState } from 'react';
import { GripVertical, MessageCircle, Mic, RotateCcw, Send, Volume2, X } from 'lucide-react';
import { useEnvironment } from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../lib/apiClient';
import { AuthUser } from '../types/app';

interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  source?: string;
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
  const [listening, setListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Ask any farming, weather-timing, or crop protection question in English, Sinhala (සිංහල), Tamil (தமிழ்), or code-mixed text.',
    },
  ]);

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
      if (e.key === 'Escape' && open) setOpen(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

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
    setInput('');
    setSpeechNotice(null);
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const res = await apiRequest<{
        source_mode: string;
        model: string;
        reply: string;
      }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          message: q,
          language: lang,
          context: {
            role: user?.role || 'visitor',
            location: user ? `${user.ds_division_id}, ${user.district_id}` : 'Sri Lanka Pilot',
            crop,
            growth_stage: `${season} Season`,
            weather_summary: `Current visual scenario: ${weather}`,
          },
        }),
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, source: `SIMULATED · ${res.model}` },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: `Assistant unavailable: ${(err as Error).message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const startVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setSpeechNotice('Voice dictation is not supported in this browser. Please type your question.');
      return;
    }
    const recognition = new Rec();
    recognition.lang = lang === 'si' ? 'si-LK' : lang === 'ta' ? 'ta-LK' : 'en-LK';
    recognition.interimResults = false;
    setListening(true);
    setSpeechNotice(null);
    recognition.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || '';
      setInput(transcript);
    };
    recognition.onerror = () => {
      setSpeechNotice('Could not capture microphone input.');
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  if (!open) {
    return (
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
  }

  return (
    <div className="no-print fixed inset-x-3 bottom-20 z-50 sm:inset-x-auto sm:bottom-6 sm:right-6">
      <div className="nova-glass-surface-elevated nova-light-adapt flex h-[min(74vh,490px)] w-full sm:w-[395px] flex-col overflow-hidden rounded-2xl border border-white/22 bg-[#061814]/96 text-[#F4F2E8] shadow-[0_28px_70px_-14px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
        <div className="flex items-center justify-between border-b border-white/12 px-4 py-3">
          <div>
            <p className="font-display text-sm font-bold">Team Nova AI Assistant</p>
            <p className="text-[11px] text-[#83B85C]">
              Context: {crop} · {weather.replace(/_/g, ' ')} · {lang.toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-1">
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
              onClick={() => setOpen(false)}
              aria-label="Close AI Assistant"
              className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="nova-scroll flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-3 ${
                m.role === 'user'
                  ? 'ml-8 bg-[#168B61]/30 border border-[#168B61]/40'
                  : 'mr-4 bg-white/8 border border-white/10'
              }`}
            >
              <p className="whitespace-pre-line leading-relaxed text-xs sm:text-sm">{m.text}</p>
              {m.role === 'assistant' && (
                <div className="mt-2 flex items-center justify-between text-[11px] text-[#F4F2E8]/60">
                  <span>{m.source || 'Team Nova Advisory'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const res = speakText(m.text);
                      if (!res.supported) setSpeechNotice(res.message);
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
          {loading && <p className="text-xs text-[#D8B45A]">Preparing demonstration answer…</p>}
          {speechNotice && <p className="text-xs text-amber-400">{speechNotice}</p>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2 border-t border-white/12 p-3"
        >
          <button
            type="button"
            onClick={startVoiceInput}
            aria-label="Voice input"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              listening
                ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                : 'border-white/15 bg-white/5 text-[#F4F2E8]/80'
            }`}
          >
            <Mic className="h-4 w-4" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask in EN / සිං / தமிழ்..."
            className="nova-input min-h-11 flex-1 rounded-xl border border-white/15 bg-black/35 px-3 text-xs text-white"
          />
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
    </div>
  );
};
