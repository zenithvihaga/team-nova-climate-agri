import { useEffect, useRef } from 'react';

/**
 * LiquidGlassCard's pointer-driven specular light for large surfaces that keep their own layout
 * and motion. The pointer position is written to CSS variables, so moving never re-renders React.
 */
export function useGlassSpotlight<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let frame = 0;
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        el.style.setProperty('--glass-x', `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`);
        el.style.setProperty('--glass-y', `${(((event.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`);
        el.dataset.lit = 'true';
      });
    };
    const leave = () => {
      cancelAnimationFrame(frame);
      el.dataset.lit = 'false';
    };
    el.addEventListener('pointermove', move, { passive: true });
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [enabled]);
  return ref;
}
