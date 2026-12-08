/** @jsxImportSource ../../i18n/auto */
import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useEnvironment } from '../../context/EnvironmentContext';
import { NOVA_SPRINGS } from '../../styles/designTokens';

export interface GlassDropdownOption {
  value: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
}

interface GlassDropdownProps {
  value: string;
  options: GlassDropdownOption[];
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  menuClassName?: string;
  align?: 'left' | 'right';
  triggerIcon?: React.ReactNode;
  compact?: boolean;
}

export const GlassDropdown: React.FC<GlassDropdownProps> = ({
  value,
  options,
  onChange,
  label,
  placeholder = 'Select',
  ariaLabel,
  className = '',
  menuClassName = '',
  align = 'left',
  triggerIcon,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const [flippedRight, setFlippedRight] = useState(align === 'right');
  const [flippedUp, setFlippedUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const { motionMode, emergencyMode } = useEnvironment();
  const prefersReduced = useReducedMotion();
  const minimalMotion = motionMode === 'essential' || emergencyMode || Boolean(prefersReduced);

  const selectedOption = options.find((o) => o.value === value);

  useEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    if (idx >= 0) setActiveIndex(idx);
  }, [value, options]);

  useEffect(() => {
    if (!open) return;

    const updateAlignment = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceRight = window.innerWidth - rect.left;
      if (align === 'right' || spaceRight < 260) {
        setFlippedRight(true);
      } else {
        setFlippedRight(false);
      }

      // Open upward when the viewport or a clipping ancestor (e.g. an
      // overflow-hidden glass card) leaves too little room below the trigger.
      let clipTop = 0;
      let clipBottom = window.innerHeight;
      let node = rootRef.current?.parentElement ?? null;
      while (node) {
        if (/(hidden|clip|auto|scroll)/.test(window.getComputedStyle(node).overflowY)) {
          const box = node.getBoundingClientRect();
          clipTop = Math.max(clipTop, box.top);
          clipBottom = Math.min(clipBottom, box.bottom);
        }
        node = node.parentElement;
      }
      const menuHeight = Math.min(options.length * 46 + 24, 280);
      const spaceBelow = clipBottom - rect.bottom;
      const spaceAbove = rect.top - clipTop;
      setFlippedUp(spaceBelow < menuHeight && spaceAbove > spaceBelow);
    };

    updateAlignment();

    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', updateAlignment);

    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', updateAlignment);
    };
  }, [open, align, options.length]);

  /** The value commits immediately; a copy of the chosen label then travels into the trigger. */
  const flyToTrigger = (source: HTMLElement, text: string) => {
    const from = source.getBoundingClientRect();
    const to = triggerRef.current?.getBoundingClientRect();
    if (minimalMotion || !to || !source.animate) return;
    const ghost = document.createElement('div');
    ghost.className = 'nova-flying-option';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.textContent = text;
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    document.body.appendChild(ghost);
    const flight = ghost.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: 'translate(0, -4px) scale(1.05)', opacity: 1, offset: 0.2 },
        { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${Math.min(1, to.width / from.width)})`, opacity: 0.2 },
      ],
      { duration: 360, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' }
    );
    flight.onfinish = flight.oncancel = () => ghost.remove();
  };

  const handleSelect = (val: string, source?: HTMLElement) => {
    const chosen = options.find((o) => o.value === val);
    if (source && chosen) flyToTrigger(source, chosen.label);
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      if (!open) {
        e.preventDefault();
        setOpen(true);
        return;
      }
    }
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % Math.max(1, options.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + options.length) % Math.max(1, options.length));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = options[activeIndex];
      if (chosen) handleSelect(chosen.value);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <motion.button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || label || placeholder}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        animate={
          minimalMotion
            ? undefined
            : {
                y: open ? -3 : 0,
                scale: open ? 1.015 : 1,
              }
        }
        whileHover={minimalMotion ? undefined : { y: -2 }}
        transition={NOVA_SPRINGS.crisp}
        className={`nova-glass-surface nova-light-adapt flex w-full items-center justify-between gap-2.5 rounded-xl border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#83B85C] ${
          compact ? 'min-h-10 px-3 py-1.5 text-xs' : 'min-h-11 px-3.5 py-2 text-xs sm:text-sm'
        } ${
          open
            ? 'border-[#83B85C]/75 bg-[#092921]/92 text-white shadow-[0_14px_34px_-10px_rgba(0,0,0,0.75)]'
            : 'border-white/16 bg-[#071E19]/82 text-[#F4F2E8] hover:border-white/30 hover:bg-[#0A2620]/88'
        } backdrop-blur-xl`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selectedOption?.icon || triggerIcon ? (
            <motion.span
              layoutId={minimalMotion ? undefined : `dd-icon-${uid}-${selectedOption?.value || 'none'}`}
              className="flex shrink-0 items-center justify-center"
            >
              {selectedOption?.icon || triggerIcon}
            </motion.span>
          ) : null}
          <span className="min-w-0 truncate">
            {label && (
              <span className="mr-1.5 text-[#F4F2E8]/60 hidden sm:inline">{label}:</span>
            )}
            <span className="font-semibold text-[#F4F2E8]">
              {selectedOption?.label || placeholder}
            </span>
          </span>
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={NOVA_SPRINGS.snappy}
          className="shrink-0 text-[#F4F2E8]/65"
        >
          <ChevronDown className="h-4 w-4" />
        </motion.span>
      </motion.button>

      {/* Desktop / Tablet Anchored Animated Glass Popover */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              role="listbox"
              aria-label={ariaLabel || label || 'Options'}
              initial={minimalMotion ? { opacity: 0 } : { opacity: 0, y: flippedUp ? 8 : -8, scale: 0.96 }}
              animate={minimalMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={minimalMotion ? { opacity: 0 } : { opacity: 0, y: flippedUp ? 6 : -6, scale: 0.97 }}
              transition={NOVA_SPRINGS.popover}
              className={`nova-glass-surface-elevated nova-light-adapt hidden sm:block absolute z-50 ${flippedUp ? 'bottom-full mb-2' : 'mt-2'} min-w-[220px] max-w-[320px] rounded-2xl border border-white/20 bg-[#061D18]/96 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.88)] backdrop-blur-2xl ${
                flippedRight ? 'right-0' : 'left-0'
              } ${menuClassName}`}
            >
              <div className="nova-scroll max-h-64 space-y-1 overflow-y-auto p-0.5">
                {options.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isFocused = idx === activeIndex;
                  return (
                    <motion.button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={(e) => handleSelect(opt.value, e.currentTarget)}
                      initial={minimalMotion ? undefined : { opacity: 0, y: 4 }}
                      animate={
                        minimalMotion
                          ? undefined
                          : { opacity: 1, y: isFocused ? -1.5 : 0 }
                      }
                      transition={{
                        ...NOVA_SPRINGS.crisp,
                        delay: minimalMotion ? 0 : Math.min(idx * 0.025, 0.14),
                      }}
                      className={`group flex min-h-11 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        isSelected
                          ? 'bg-[#168B61]/35 text-[#F4F2E8] ring-1 ring-[#83B85C]/65 shadow-sm'
                          : isFocused
                          ? 'bg-white/12 text-[#F4F2E8] shadow-sm'
                          : 'text-[#F4F2E8]/85 hover:bg-white/10'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {opt.icon && (
                          <span className="flex shrink-0 items-center justify-center">
                            {opt.icon}
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{opt.label}</span>
                          {opt.sublabel && (
                            <span className="block truncate text-[11px] text-[#F4F2E8]/60">
                              {opt.sublabel}
                            </span>
                          )}
                        </span>
                      </span>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-[#83B85C]" />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>

            {/* Mobile One-Handed Bottom Sheet Picker */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs sm:hidden"
            >
              <motion.div
                initial={minimalMotion ? { opacity: 0 } : { y: '100%' }}
                animate={minimalMotion ? { opacity: 1 } : { y: 0 }}
                exit={minimalMotion ? { opacity: 0 } : { y: '100%' }}
                transition={NOVA_SPRINGS.gentle}
                onClick={(e) => e.stopPropagation()}
                role="listbox"
                aria-label={ariaLabel || label || 'Options'}
                className="nova-glass-surface-elevated nova-light-adapt w-full rounded-t-3xl border-t border-white/20 bg-[#071E19]/98 p-5 pb-8 shadow-2xl"
              >
                <div className="mb-4 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-[#F4F2E8]">
                    {label || ariaLabel || placeholder}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close selector"
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="nova-scroll max-h-[58vh] space-y-2 overflow-y-auto pr-1">
                  {options.map((opt) => {
                    const isSelected = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={(e) => handleSelect(opt.value, e.currentTarget)}
                        className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-left text-sm transition ${
                          isSelected
                            ? 'border-[#83B85C] bg-[#168B61]/35 text-white font-semibold'
                            : 'border-white/12 bg-white/6 text-[#F4F2E8]/90'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                          <span className="min-w-0">
                            <span className="block truncate">{opt.label}</span>
                            {opt.sublabel && (
                              <span className="block truncate text-xs text-[#F4F2E8]/60">
                                {opt.sublabel}
                              </span>
                            )}
                          </span>
                        </span>
                        {isSelected && <Check className="h-4 w-4 shrink-0 text-[#83B85C]" />}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
