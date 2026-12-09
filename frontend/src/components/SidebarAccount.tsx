import React from 'react';
import { LogOut } from 'lucide-react';
import { AuthUser } from '../types/app';

/** First letter of up to two words (any script) for the avatar. */
function initialsOf(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '');
  return letters.join('').toUpperCase() || '?';
}

/**
 * Pinned sidebar footer: optional extra rows (e.g. the Profile link), the signed-in
 * identity, and a Sign Out button that is always visible without scrolling the page.
 * In the collapsed icon rail the avatar and the Sign Out icon stay in view; the text
 * keeps its width and is clipped by the rail, so nothing reflows while it animates.
 */
export const SidebarAccount: React.FC<{
  user: AuthUser;
  signOutLabel: string;
  onSignOut: () => void;
  collapsed?: boolean;
  children?: React.ReactNode;
}> = ({ user, signOutLabel, onSignOut, collapsed = false, children }) => (
  <div className="mt-4 shrink-0 space-y-2.5 border-t border-white/12 pt-4">
    {children}

    <div
      className="flex items-center gap-2.5 px-1 text-xs"
      title={collapsed ? `${user.full_name} · ${user.reference_id}` : undefined}
    >
      <span
        aria-hidden="true"
        className="nova-brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
      >
        {initialsOf(user.full_name)}
      </span>
      <div className={`w-40 shrink-0 transition-opacity duration-200 ${collapsed ? 'opacity-0' : 'opacity-100'}`}>
        <p className="break-words font-semibold text-[#F4F2E8]">{user.full_name}</p>
        <p className="truncate font-mono-tabular text-[#F4F2E8]/70">{user.reference_id}</p>
      </div>
    </div>

    <button
      type="button"
      onClick={onSignOut}
      title={collapsed ? signOutLabel : undefined}
      className="nova-signout flex min-h-11 w-full items-center gap-2 overflow-hidden rounded-xl border px-3.5 text-sm font-semibold"
    >
      <LogOut className="h-4 w-4 shrink-0" />
      <span className={`truncate transition-opacity duration-200 ${collapsed ? 'opacity-0' : 'opacity-100'}`}>
        {signOutLabel}
      </span>
    </button>
  </div>
);
