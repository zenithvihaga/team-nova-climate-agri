/** @jsxImportSource ../i18n/auto */
import React from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

/** Collapses the desktop sidebar to an icon rail and, from the rail, opens it again. */
export const SidebarToggle: React.FC<{ collapsed: boolean; onToggle: () => void; controls?: string }> = ({
  collapsed,
  onToggle,
  controls,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={!collapsed}
    aria-controls={controls}
    aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
    title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
    data-testid="sidebar-toggle"
    className={`nova-sidebar-toggle flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
      collapsed ? 'is-collapsed' : ''
    }`}
  >
    {collapsed ? (
      <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
    ) : (
      <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
    )}
  </button>
);
