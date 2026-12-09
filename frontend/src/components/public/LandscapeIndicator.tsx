import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Pause, Play } from 'lucide-react';
import { SCENE_SECONDS, usePlayback } from '../../environment/playback';
import { SCENES } from '../../environment/scenes';
import type { HomeCopy } from '../../i18n/home';
import type { LangCode } from '../../i18n/translations';

/**
 * Small controls for the self-changing hero backdrop: pause/play, one dot per landscape
 * (the current dot fills while it is on screen) and the photo credit.
 */
export const LandscapeIndicator: React.FC<{
  lang: LangCode;
  reduced: boolean;
  copy: HomeCopy['scenes'];
  photoLabel: string;
}> = ({ lang, reduced, copy, photoLabel }) => {
  const { index, playing, active, select, togglePlaying } = usePlayback();
  const scene = SCENES[index];

  return (
    <div className="flex min-h-[32px] max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-2" data-testid="landscape-indicator">
      <div role="group" aria-label={copy.label} className="nova-scene-dots flex items-center rounded-full py-0.5 pl-0.5 pr-1.5">
        <button
          type="button"
          onClick={togglePlaying}
          aria-label={playing ? copy.pause : copy.play}
          title={playing ? copy.pause : copy.play}
          className="nova-scene-toggle flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
        >
          {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        </button>
        {SCENES.map((item, i) => {
          const current = i === index;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => select(i)}
              aria-label={copy.item
                .replace('{n}', String(i + 1))
                .replace('{total}', String(SCENES.length))
                .replace('{name}', `${item.title[lang]}, ${item.place[lang]}`)}
              aria-current={current ? 'true' : undefined}
              title={`${item.title[lang]} · ${item.place[lang]}`}
              data-scene-dot={item.id}
              className={`nova-scene-dot flex h-7 shrink-0 items-center justify-center rounded-full ${current ? 'w-9' : 'w-6'}`}
            >
              <span className={`nova-scene-dot-track relative block h-1.5 overflow-hidden rounded-full ${current ? 'w-6' : 'w-1.5'}`}>
                {current && (
                  <span
                    key={index}
                    className="nova-scene-dot-fill absolute inset-0 rounded-full"
                    style={{ animationDuration: `${SCENE_SECONDS}s`, animationPlayState: active ? 'running' : 'paused' }}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="min-w-0 max-w-full">
        <AnimatePresence mode="wait" initial={false}>
          {scene.credit && (
            <motion.p
              key={scene.id}
              data-testid="photo-credit"
              className="nova-credit w-fit max-w-full rounded-full px-3 py-1 text-center text-[11px] opacity-80"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduced ? 0.01 : 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              {photoLabel}: {scene.credit.author} ·{' '}
              <a href={scene.credit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                {scene.credit.license}
              </a>
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
