import { useEffect, useState } from 'react';
import { useT } from '../i18n/index.js';

function AnimatedNumber({ value, decimals = 0 }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const target = Number(value) || 0;
    const start = Number(display) || 0;
    if (start === target) return;
    const duration = 380;
    const t0 = performance.now();
    let raf;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      const current = start + (target - start) * p;
      setDisplay(decimals > 0 ? Number(current.toFixed(decimals)) : Math.round(current));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, decimals]);

  return <>{Number(display).toLocaleString()}</>;
}

export default function ImpactCounter({ impact }) {
  const t = useT();
  const data = impact ?? {
    water_l: 4000,
    fertilizer_kg: 15,
    money_rs: 4500,
    energy_kwh: 2.5,
    co2e_kg: 46.2,
  };

  const metrics = [
    { key: 'water', label: t('farmer.water_saved'), value: data.water_l, suffix: ' L', decimals: 0 },
    { key: 'fert', label: t('farmer.fertilizer_saved'), value: data.fertilizer_kg, suffix: ' kg', decimals: 1 },
    { key: 'money', label: t('farmer.money_saved'), value: data.money_rs, prefix: 'Rs. ', decimals: 0 },
    { key: 'energy', label: t('farmer.energy_saved'), value: data.energy_kwh, suffix: ' kWh', decimals: 1 },
    { key: 'co2', label: t('farmer.co2_saved'), value: data.co2e_kg, suffix: ' kg CO₂e', decimals: 1, highlight: true },
  ];

  return (
    <section className="agri-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold sm:text-lg">{t('farmer.impact_title')}</h2>
        <span className="rounded-full border border-[#DCE6DC] bg-[#F6F9F6] px-3 py-1 text-xs font-medium text-gray-600 dark:border-[#23382A] dark:bg-[#0B140E] dark:text-gray-300">
          {t('farmer.impact_note')}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {metrics.map((m) => (
          <div
            key={m.key}
            className={`rounded-xl border p-3 transition-all ${
              m.highlight
                ? 'col-span-2 border-[#16a34a]/50 bg-[#14532d]/10 dark:border-[#34D399]/50 dark:bg-[#34D399]/15 sm:col-span-1'
                : 'border-[#DCE6DC] bg-[#F6F9F6] dark:border-[#23382A] dark:bg-[#0B140E]/80'
            }`}
          >
            <p className="text-xs text-gray-600 dark:text-gray-400 break-words">{m.label}</p>
            <p
              className={`mt-1 text-lg font-bold ${
                m.highlight ? 'text-[#14532d] dark:text-[#34D399]' : ''
              }`}
            >
              {m.prefix ?? ''}
              <AnimatedNumber value={m.value} decimals={m.decimals} />
              {m.suffix ?? ''}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
