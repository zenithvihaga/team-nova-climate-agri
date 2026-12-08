/** @jsxImportSource ../i18n/auto */
import React from 'react';
import { AlertCircle, CheckCircle2, CloudOff, Lock, Sprout, Wrench } from 'lucide-react';
import { LiquidGlassCard } from './LiquidGlassCard';
import { useEnvironment } from '../context/EnvironmentContext';

export type EmptyStateVariant =
  | 'no_records'
  | 'loading'
  | 'network_error'
  | 'unauthorized'
  | 'unsupported'
  | 'no_alerts';

interface EmptyStateCardProps {
  variant: EmptyStateVariant;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
}

export const EmptyStateCard: React.FC<EmptyStateCardProps> = ({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
}) => {
  const { crop } = useEnvironment();

  const iconMap: Record<EmptyStateVariant, React.ReactNode> = {
    no_records: <Sprout className="h-8 w-8 text-[#83B85C]" />,
    loading: <Sprout className="h-8 w-8 animate-pulse text-[#75B9D4]" />,
    network_error: <CloudOff className="h-8 w-8 text-amber-300" />,
    unauthorized: <Lock className="h-8 w-8 text-[#D8B45A]" />,
    unsupported: <Wrench className="h-8 w-8 text-[#75B9D4]" />,
    no_alerts: <CheckCircle2 className="h-8 w-8 text-[#83B85C]" />,
  };

  return (
    <LiquidGlassCard
      interactive={false}
      emphasis={variant === 'network_error' || variant === 'unauthorized' ? 'alert' : 'default'}
      className={`p-8 text-center ${className}`}
    >
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/6">
        {iconMap[variant] || <AlertCircle className="h-8 w-8 text-[#D8B45A]" />}
      </div>
      <p className="mt-4 text-[11px] uppercase tracking-wider text-[#D8B45A]">
        {crop} · {variant.replace(/_/g, ' ')}
      </p>
      <h3 className="mt-1 font-display text-lg font-bold text-[#F4F2E8]">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#F4F2E8]/75">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#168B61] px-5 text-xs font-semibold text-white transition hover:bg-[#199e6f]"
        >
          {actionLabel}
        </button>
      )}
    </LiquidGlassCard>
  );
};
