/** Landscape playback shared by the hero controls and the backdrop. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SCENES } from './scenes';

/** Seconds each landscape stays on screen before the next one fades in. */
export const SCENE_SECONDS = 7;

/** A visitor's pause is kept for the rest of the browser session. */
const PAUSED_KEY = 'nova_landscapes_paused';

interface Playback {
  index: number;
  playing: boolean;
  /** false while the hero is off screen or the tab is hidden: the timer waits. */
  active: boolean;
  select: (index: number) => void;
  step: (delta: number) => void;
  togglePlaying: () => void;
  setHeroVisible: (visible: boolean) => void;
}

const PlaybackContext = createContext<Playback | null>(null);

function readPaused(): boolean {
  try {
    return window.sessionStorage.getItem(PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

export const PlaybackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [index, setIndex] = useState(0);
  // Landscapes change on their own for everyone. With reduced motion the backdrop only
  // cross-fades (no zoom), and the pause control is always one click away.
  const [playing, setPlaying] = useState(() => !readPaused());
  const [heroVisible, setHeroVisible] = useState(true);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const active = playing && heroVisible && pageVisible;

  useEffect(() => {
    const onChange = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  useEffect(() => {
    try {
      if (playing) window.sessionStorage.removeItem(PAUSED_KEY);
      else window.sessionStorage.setItem(PAUSED_KEY, '1');
    } catch {
      /* Storage can be unavailable (private mode); playback still works. */
    }
  }, [playing]);

  // A manual selection changes `index`, which restarts the interval from zero.
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % SCENES.length), SCENE_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [active, index]);

  const select = useCallback((next: number) => setIndex(((next % SCENES.length) + SCENES.length) % SCENES.length), []);
  const step = useCallback((delta: number) => setIndex((i) => (i + delta + SCENES.length) % SCENES.length), []);
  const togglePlaying = useCallback(() => setPlaying((p) => !p), []);

  const value = useMemo(
    () => ({ index, playing, active, select, step, togglePlaying, setHeroVisible }),
    [index, playing, active, select, step, togglePlaying]
  );
  return <PlaybackContext.Provider value={value}>{children}</PlaybackContext.Provider>;
};

export function usePlayback(): Playback {
  const ctx = useContext(PlaybackContext);
  if (!ctx) throw new Error('usePlayback must be used inside PlaybackProvider');
  return ctx;
}
