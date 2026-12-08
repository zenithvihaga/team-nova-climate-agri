/** @jsxImportSource ../../i18n/auto */
import React, { useState } from 'react';
import { Droplets, Info, Leaf, Zap } from 'lucide-react';
import { LiquidGlassCard } from '../LiquidGlassCard';
import { CircularProgressRing } from '../charts/WeatherCharts';
import { IS_LIVE_API } from '../../lib/apiClient';
import { ImpactRecord } from '../../types/app';

export const ImpactView: React.FC<{ impact: ImpactRecord | null }> = ({ impact }) => {
  const [showMethod, setShowMethod] = useState(false);

  if (!impact) return null;

  const maxWater = Math.max(2000, ...impact.weekly_history.map((d) => d.water_l));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold">Environmental & Financial Impact</h2>
          <p className="mt-1 text-sm text-[#F4F2E8]/75">
            Estimated savings computed strictly from deterministic formulas and verified idempotent task completions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMethod(!showMethod)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-medium hover:bg-white/20"
        >
          <Info className="h-4 w-4 text-[#75B9D4]" />
          <span>{showMethod ? 'Hide Methodology' : 'Calculation Methodology'}</span>
        </button>
      </div>

      {showMethod && (
        <LiquidGlassCard className="p-5 text-sm">
          <h3 className="font-semibold text-[#75B9D4]">
            Deterministic Impact Transparency (Never AI-Generated)
          </h3>
          <p className="mt-2 text-[#F4F2E8]/85">
            {IS_LIVE_API ? (
              'The server credits each completed task once, using fixed per-acre model estimates: 4,000 L water, 15 kg fertilizer, Rs. 4,500, 2.5 kWh and 46.2 kg CO2e.'
            ) : (
            <>
            Each completed daily farming task applies crop-specific conservation coefficients scaled by your plot acreage (e.g., skipping an unnecessary paddy pump cycle saves ~1,850 L/acre × 0.5 scaling factor; delaying pre-rain urea saves ~4.5 kg/acre × 0.4). Duplicate task completions are blocked server-side so totals cannot be artificially inflated.
            </>
            )}
          </p>
          <p className="mt-2 text-xs text-[#F4F2E8]/65">
            Label distinction: Figures below are <strong>Estimated Savings</strong> derived from <strong>Recorded Activities</strong> ({impact.completed_task_count} completed tasks), not metered sensor measurements.
          </p>
        </LiquidGlassCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <LiquidGlassCard className="p-5">
          <Droplets className="h-5 w-5 text-[#75B9D4]" />
          <p className="mt-3 font-mono-tabular text-2xl font-bold text-[#75B9D4]">
            {impact.water_saved_litres.toLocaleString()} L
          </p>
          <p className="mt-1 text-xs text-[#F4F2E8]/70">Estimated Water Saved</p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5">
          <Leaf className="h-5 w-5 text-[#83B85C]" />
          <p className="mt-3 font-mono-tabular text-2xl font-bold text-[#83B85C]">
            {impact.fertilizer_saved_kg} kg
          </p>
          <p className="mt-1 text-xs text-[#F4F2E8]/70">Estimated Fertilizer Saved</p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5">
          <Zap className="h-5 w-5 text-[#D8B45A]" />
          <p className="mt-3 font-mono-tabular text-2xl font-bold text-[#D8B45A]">
            {impact.energy_saved_kwh} kWh
          </p>
          <p className="mt-1 text-xs text-[#F4F2E8]/70">Estimated Pump Energy Saved</p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5">
          <Leaf className="h-5 w-5 text-[#168B61]" />
          <p className="mt-3 font-mono-tabular text-2xl font-bold text-[#168B61]">
            {impact.co2e_avoided_kg} kg
          </p>
          <p className="mt-1 text-xs text-[#F4F2E8]/70">Estimated Avoided CO2e</p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5">
          <p className="text-xs text-[#D8B45A]">Financial Outcome</p>
          <p className="mt-3 font-mono-tabular text-2xl font-bold text-white">
            LKR {impact.financial_savings_lkr.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#F4F2E8]/70">Estimated Input Savings</p>
        </LiquidGlassCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <LiquidGlassCard className="p-6 lg:col-span-5">
          <h3 className="font-display text-lg font-semibold">Seasonal Efficiency Milestones</h3>
          <div className="mt-5 space-y-5">
            <CircularProgressRing
              value={impact.completed_task_count}
              max={15}
              label="Climate-Smart Actions Logged This Cycle"
              color="#168B61"
            />
            <CircularProgressRing
              value={Math.round(impact.water_saved_litres)}
              max={25000}
              label="Litres Conserved Toward 25,000 L Target"
              color="#75B9D4"
            />
          </div>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-6 lg:col-span-7">
          <h3 className="font-display text-lg font-semibold">
            7-Day Estimated Water Conservation (Litres)
          </h3>
          <div className="mt-6 grid grid-cols-7 items-end gap-3 h-48">
            {impact.weekly_history.map((item) => {
              const pct = Math.max(8, Math.round((item.water_l / maxWater) * 100));
              return (
                <div key={item.day} className="flex flex-col items-center justify-end h-full gap-2">
                  <span className="font-mono-tabular text-[11px] text-[#75B9D4]">
                    {item.water_l}
                  </span>
                  <div className="w-full max-w-[40px] flex-1 flex items-end rounded-lg bg-white/5 p-1">
                    <div
                      className="w-full rounded-md bg-gradient-to-t from-[#168B61] to-[#75B9D4] transition-all duration-500"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs text-[#F4F2E8]/75">{item.day}</span>
                </div>
              );
            })}
          </div>
        </LiquidGlassCard>
      </div>
    </div>
  );
};
