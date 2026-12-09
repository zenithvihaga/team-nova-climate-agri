import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Sprout } from 'lucide-react';
import { SCENE_SECONDS, usePlayback } from '../../environment/playback';
import { photoSrc, SCENES } from '../../environment/scenes';
import type { LangCode } from '../../i18n/translations';

const EASE = [0.16, 1, 0.3, 1] as const;
const EXPAND_SECONDS = 0.95;

interface SceneCarouselProps {
  lang: LangCode;
  reduced: boolean;
  labels: { label: string; previous: string; next: string };
  /** The hero section: the expanding photo is drawn inside it, beneath its scrim and copy. */
  stage: React.RefObject<HTMLElement | null>;
}

interface Expanding {
  id: string;
  src: string;
  focus: string;
  /** clip-path matching the clicked card, so the photo grows out of it. */
  from: string;
}

/**
 * Hero landscape cards. Choosing a card grows its photograph to full screen with a clip-path,
 * then hands over to the living backdrop, which keeps playing the scenes as before.
 */
export const SceneCarousel: React.FC<SceneCarouselProps> = ({ lang, reduced, labels, stage }) => {
  const { index, active, select, step } = usePlayback();
  const listRef = useRef<HTMLUListElement>(null);
  const timers = useRef<number[]>([]);
  const [expanding, setExpanding] = useState<Expanding | null>(null);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  // Keep the current card in view inside the strip; this never scrolls the page itself.
  useEffect(() => {
    const list = listRef.current;
    const card = list?.children[index] as HTMLElement | undefined;
    if (!list || !card) return;
    const left = card.offsetLeft - (list.clientWidth - card.offsetWidth) / 2;
    list.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' });
  }, [index, reduced]);

  const choose = (next: number, card: HTMLElement) => {
    if (next === index || expanding) return;
    const item = SCENES[next];
    if (reduced || !item.photo) {
      select(next);
      return;
    }
    const host = stage.current;
    if (!host) {
      select(next);
      return;
    }
    const r = card.getBoundingClientRect();
    const s = host.getBoundingClientRect();
    const from = `inset(${r.top - s.top}px ${s.right - r.right}px ${s.bottom - r.bottom}px ${r.left - s.left}px round 16px)`;
    setExpanding({ id: item.id, src: photoSrc(item.photo, 1600), focus: item.focus, from });
    timers.current.push(
      window.setTimeout(() => select(next), EXPAND_SECONDS * 1000),
      // The backdrop cross-fades for 1.6s; the expanded photo fades out over it.
      window.setTimeout(() => setExpanding(null), EXPAND_SECONDS * 1000 + 1500)
    );
  };

  return (
    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
      {stage.current && createPortal(
      <AnimatePresence>
        {expanding && (
          <motion.div
            key={expanding.id}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
            initial={{ clipPath: expanding.from }}
            animate={{ clipPath: 'inset(0px 0px 0px 0px round 0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.9, ease: 'easeOut' } }}
            transition={{ duration: EXPAND_SECONDS, ease: EASE }}
          >
            <motion.img
              src={expanding.src}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: expanding.focus }}
              initial={{ scale: 1.2 }}
              animate={{ scale: 1.06 }}
              transition={{ duration: EXPAND_SECONDS + 0.4, ease: EASE }}
            />
            <div className="nova-expand-veil absolute inset-0" />
          </motion.div>
        )}
      </AnimatePresence>,
      stage.current
      )}

      <button
        type="button"
        onClick={() => step(-1)}
        aria-label={labels.previous}
        className="nova-carousel-arrow hidden h-12 w-12 shrink-0 items-center justify-center rounded-full sm:flex"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <ul ref={listRef} aria-label={labels.label} className="nova-carousel-track relative flex min-w-0 gap-2.5 overflow-x-auto px-1.5 py-3 sm:gap-3">
        {SCENES.map((item, i) => {
          const current = i === index;
          const name = `${item.title[lang]} · ${item.place[lang]}`;
          return (
            <motion.li
              key={item.id}
              className="shrink-0"
              initial={reduced ? false : { opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, ease: EASE, delay: reduced ? 0 : 0.55 + i * 0.07 }}
            >
              <button
                type="button"
                aria-pressed={current}
                aria-label={name}
                title={name}
                data-active={current ? 'true' : 'false'}
                onClick={(event) => choose(i, event.currentTarget)}
                className="nova-scene-card group relative block h-[112px] w-[86px] overflow-hidden rounded-2xl sm:h-[124px] sm:w-[98px]"
              >
                {item.photo ? (
                  <img
                    src={photoSrc(item.photo, 828)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    style={{ objectPosition: item.focus }}
                  />
                ) : (
                  <span aria-hidden="true" className="nova-scene-illustration absolute inset-0 flex items-center justify-center">
                    <Sprout className="h-7 w-7" />
                  </span>
                )}
                <span aria-hidden="true" className="nova-scene-shade absolute inset-0" />
                <span aria-hidden="true" className="nova-scene-label absolute inset-x-1.5 bottom-2 line-clamp-2 text-left text-[10.5px] font-semibold leading-tight sm:inset-x-2 sm:text-[10.5px]">
                  {item.place[lang]}
                </span>
                {current && (
                  <span aria-hidden="true" className="nova-scene-progress absolute left-2 right-2 top-2 h-[3px] overflow-hidden rounded-full">
                    <span
                      key={index}
                      className="block h-full origin-left"
                      style={{ animationDuration: `${SCENE_SECONDS}s`, animationPlayState: active ? 'running' : 'paused' }}
                    />
                  </span>
                )}
              </button>
            </motion.li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => step(1)}
        aria-label={labels.next}
        className="nova-carousel-arrow hidden h-12 w-12 shrink-0 items-center justify-center rounded-full sm:flex"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
};
