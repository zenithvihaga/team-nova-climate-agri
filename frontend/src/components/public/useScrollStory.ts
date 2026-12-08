import { useEffect } from 'react';

/**
 * Direction-aware entrances. Content is fully visible by default; an animation only plays as an
 * element enters, so nothing can be left hidden if scripting or motion is unavailable.
 */
export function useScrollStory(container: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const root = container.current;
    if (!root || !enabled || !('IntersectionObserver' in window)) return;
    let lastY = window.scrollY;
    let direction = 1;
    const onScroll = () => {
      direction = window.scrollY >= lastY ? 1 : -1;
      lastY = window.scrollY;
    };
    const play = (el: Element) => {
      const kind = el.getAttribute('data-reveal');
      const group = el.parentElement ? [...el.parentElement.querySelectorAll(':scope > [data-reveal]')] : [];
      const delay = Math.max(0, group.indexOf(el)) * 70;
      const from =
        kind === 'left' ? 'translate3d(-44px, 0, 0)'
        : kind === 'zoom' ? `translate3d(0, ${26 * direction}px, 0) scale(0.92)`
        : `translate3d(0, ${42 * direction}px, 0)`;
      (el as HTMLElement).animate(
        [
          { opacity: 0, transform: from },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        // A slight overshoot gives the settle; fill only covers the stagger delay.
        { duration: 620, delay, easing: 'cubic-bezier(0.2, 1.18, 0.32, 1)', fill: 'backwards' }
      );
      el.setAttribute('data-revealed', String(Number(el.getAttribute('data-revealed') ?? 0) + 1));
    };
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && play(entry.target)),
      { threshold: 0.12 }
    );
    root.querySelectorAll('[data-reveal]').forEach((el) => observer.observe(el));
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [container, enabled]);
}
