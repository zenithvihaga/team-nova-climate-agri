import { useCallback, useEffect, useState, type TransitionEvent } from 'react';

const STORAGE_KEY = 'nova_sidebar_collapsed';

/** Desktop sidebar collapsed (icon rail) or expanded; the choice is remembered on this device. */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
  }, [collapsed]);

  const toggle = useCallback(() => setCollapsed((value) => !value), []);
  return { collapsed, toggle };
}

/**
 * After the sidebar's width transition ends, tell size-dependent widgets (Leaflet maps,
 * charts, floating panels) to re-measure; they also follow the live resize while it runs.
 */
export function announceLayoutResize(event: TransitionEvent<HTMLElement>) {
  if (event.target !== event.currentTarget || event.propertyName !== 'width') return;
  window.dispatchEvent(new Event('resize'));
}
