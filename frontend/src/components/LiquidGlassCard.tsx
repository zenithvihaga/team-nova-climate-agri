import React, { createContext, useContext, useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useEnvironment } from '../context/EnvironmentContext';

interface FocusGroupContextValue {
  focusedId: string | null;
  setFocusedId: (id: string | null) => void;
}

const FocusDepthContext = createContext<FocusGroupContextValue | null>(null);

export const FocusDepthGroup: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  return (
    <FocusDepthContext.Provider value={{ focusedId, setFocusedId }}>
      <div className={className}>{children}</div>
    </FocusDepthContext.Provider>
  );
};

/** Pointer-light tint per crop theme; shared with surfaces that reuse the glass spotlight. */
const ACCENT_GLOW: Record<string, string> = {
  neutral: 'rgba(22, 139, 97, 0.18)',
  paddy: 'rgba(131, 184, 92, 0.24)',
  chilli: 'rgba(216, 100, 74, 0.22)',
  tomato: 'rgba(216, 180, 90, 0.24)',
  carrot: 'rgba(224, 134, 65, 0.22)',
  potato: 'rgba(117, 185, 212, 0.24)',
};
export const glassGlowFor = (crop: string) => ACCENT_GLOW[crop] || 'rgba(22, 139, 97, 0.2)';

export type GlassElevationSize = 'control' | 'small' | 'standard' | 'large';

interface LiquidGlassCardProps {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  emphasis?: 'default' | 'elevated' | 'alert';
  elevationSize?: GlassElevationSize;
  selected?: boolean;
  showSelectedBadge?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

export const LiquidGlassCard: React.FC<LiquidGlassCardProps> = ({
  children,
  className = '',
  interactive = true,
  emphasis = 'default',
  elevationSize = 'standard',
  selected = false,
  showSelectedBadge = true,
  onClick,
  ariaLabel,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const autoId = useId();
  const focusCtx = useContext(FocusDepthContext);
  const { motionMode, emergencyMode, crop } = useEnvironment();
  const [pointer, setPointer] = useState({ x: 50, y: 50, rx: 0, ry: 0, hovered: false });

  const isEssential = motionMode === 'essential' || emergencyMode;
  const disablePointerTilt = isEssential || !interactive;

  const isGroupDimmed =
    !isEssential &&
    focusCtx !== null &&
    focusCtx.focusedId !== null &&
    focusCtx.focusedId !== autoId &&
    !selected;

  const elevationMap: Record<
    GlassElevationSize,
    { liftY: number; scale: number; maxTilt: number }
  > = {
    control: { liftY: -4, scale: 1.03, maxTilt: 1.8 },
    small: { liftY: -6, scale: 1.028, maxTilt: 2.4 },
    standard: { liftY: -9, scale: 1.032, maxTilt: 3.0 },
    large: { liftY: -13, scale: 1.042, maxTilt: 3.6 },
  };

  const params = elevationMap[elevationSize];

  const updatePointer = (clientX: number, clientY: number) => {
    if (disablePointerTilt || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = ((clientX - rect.left) / rect.width) * 100;
    const py = ((clientY - rect.top) / rect.height) * 100;
    const rx = ((py - 50) / 50) * -params.maxTilt;
    const ry = ((px - 50) / 50) * params.maxTilt;
    setPointer({ x: px, y: py, rx, ry, hovered: true });
    if (focusCtx) focusCtx.setFocusedId(autoId);
  };

  const handleEnter = () => {
    if (!interactive) return;
    setPointer((p) => ({ ...p, hovered: true }));
    if (focusCtx) focusCtx.setFocusedId(autoId);
  };

  const handleLeave = () => {
    setPointer((p) => ({ ...p, rx: 0, ry: 0, hovered: false }));
    if (focusCtx && focusCtx.focusedId === autoId) focusCtx.setFocusedId(null);
  };

  const glowColor = glassGlowFor(crop);
  const isElevatedState = !isEssential && interactive && (pointer.hovered || selected);

  const computedTransform = (() => {
    if (isEssential) {
      return selected ? 'translateY(-3px)' : undefined;
    }
    if (!interactive) return undefined;
    if (pointer.hovered) {
      return `perspective(1000px) translate3d(0, ${params.liftY}px, 0) rotateX(${pointer.rx.toFixed(
        2
      )}deg) rotateY(${pointer.ry.toFixed(2)}deg) scale(${params.scale})`;
    }
    if (selected) {
      return `perspective(1000px) translate3d(0, ${Math.round(
        params.liftY * 0.72
      )}px, 0) scale(${(1 + (params.scale - 1) * 0.6).toFixed(3)})`;
    }
    if (isGroupDimmed) {
      return 'perspective(1000px) translate3d(0, 0, 0) scale(0.985)';
    }
    return 'perspective(1000px) translate3d(0, 0, 0) scale(1)';
  })();

  const surfaceStyles = emergencyMode
    ? selected
      ? 'bg-[#2A0E12] border-2 border-rose-400 shadow-none'
      : 'bg-[#1D0B0E] border border-rose-400/75 shadow-none'
    : emphasis === 'alert'
    ? 'bg-[#241013]/88 border border-rose-400/50 backdrop-blur-xl'
    : emphasis === 'elevated'
    ? 'nova-glass-surface-elevated bg-[#08221D]/78 border border-white/20 backdrop-blur-2xl'
    : 'nova-glass-surface bg-[#071D19]/74 border border-white/15 backdrop-blur-xl';

  const activeShadow = emergencyMode
    ? undefined
    : isElevatedState
    ? '0 28px 64px -14px rgba(0, 0, 0, 0.55), 0 0 28px -6px rgba(131, 184, 92, 0.22)'
    : emphasis === 'elevated'
    ? '0 22px 54px -15px rgba(0, 0, 0, 0.48)'
    : '0 14px 36px -12px rgba(0, 0, 0, 0.40)';

  return (
    <div
      ref={cardRef}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-pressed={onClick && selected ? true : undefined}
      aria-label={ariaLabel}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      onMouseEnter={handleEnter}
      onMouseMove={(e) => updatePointer(e.clientX, e.clientY)}
      onFocus={handleEnter}
      onBlur={handleLeave}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (t) updatePointer(t.clientX, t.clientY);
      }}
      onMouseLeave={handleLeave}
      onTouchEnd={handleLeave}
      style={{
        transform: computedTransform,
        boxShadow: activeShadow,
        opacity: isGroupDimmed ? 0.72 : 1,
        filter:
          isGroupDimmed && motionMode === 'cinematic'
            ? 'blur(0.75px)'
            : undefined,
        zIndex: pointer.hovered ? 25 : selected ? 15 : undefined,
        borderColor: selected
          ? 'rgba(131, 184, 92, 0.75)'
          : pointer.hovered
          ? 'rgba(255, 255, 255, 0.34)'
          : undefined,
        transition: isEssential
          ? 'border-color 150ms ease, opacity 150ms ease'
          : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1), border-color 220ms ease, opacity 220ms ease, filter 220ms ease',
      }}
      className={`nova-light-adapt relative overflow-hidden rounded-2xl text-[#F4F2E8] ${surfaceStyles} ${
        onClick ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#83B85C]' : ''
      } ${className}`}
    >
      {/* Pointer-driven specular light surface */}
      {!disablePointerTilt && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: pointer.hovered ? 1 : selected ? 0.65 : 0.3,
            background: `radial-gradient(440px circle at ${pointer.x}% ${pointer.y}%, ${glowColor}, transparent 68%)`,
          }}
        />
      )}

      {/* Top specular glass edge reflection */}
      {!emergencyMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px transition-opacity duration-200"
          style={{
            opacity: isElevatedState ? 1 : 0.55,
            background: selected
              ? 'linear-gradient(90deg, transparent, rgba(131,184,92,0.85), rgba(255,255,255,0.65), transparent)'
              : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)',
          }}
        />
      )}

      {/* Non-color-only persistent selected indicator */}
      {selected && showSelectedBadge && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-2.5 z-20 flex h-5 w-5 items-center justify-center rounded-full bg-[#83B85C] text-[#051713] shadow-md"
        >
          <Check className="h-3.5 w-3.5 stroke-[2.75]" />
        </div>
      )}

      <div className="relative z-10">{children}</div>
    </div>
  );
};
