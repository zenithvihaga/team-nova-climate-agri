/** Landscape playback shared by the hero toolbar and the backdrop. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SCENES } from './scenes';

export const SCENE_SECONDS = 12;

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

export const PlaybackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [heroVisible, setHeroVisible] = useState(true);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const active = playing && heroVisible && pageVisible;

  useEffect(() => {
    const onChange = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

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
