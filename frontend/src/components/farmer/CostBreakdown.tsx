/** @jsxImportSource ../../i18n/auto */
import React from 'react';
import { CropCatalogItem } from '../../types/app';

const PARTS = [
  ['seed', 'Seed'],
  ['fertilizer', 'Fertilizer'],
  ['labour', 'Labour'],
  ['other', 'Other / Machinery'],
] as const;

/**
 * Compact four-part cost split (seed, fertilizer, labour, other), scaled by acres.
 * Labels are translated by the auto runtime; amounts are deterministic catalog values.
 */
export const CostBreakdown: React.FC<{
  breakdown: CropCatalogItem['cost_breakdown_per_acre_lkr'];
  acres?: number;
  className?: string;
}> = ({ breakdown, acres = 1, className = '' }) => (
  <dl className={`grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4 ${className}`}>
    {PARTS.map(([key, label]) => (
      <div key={key} className="min-w-0">
        <dt className="text-[#F4F2E8]/65">{label}</dt>
        <dd className="font-mono-tabular font-semibold">
          LKR {Math.round(breakdown[key] * acres).toLocaleString()}
        </dd>
      </div>
    ))}
  </dl>
);
