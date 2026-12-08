import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cloud, CloudDrizzle, CloudLightning, CloudRain, CloudSun, Droplets, MapPin, Moon, Sun, Wind } from 'lucide-react';
import { useEnvironment } from '../../context/EnvironmentContext';
import { useLanguage } from '../../context/LanguageContext';
import { chrome, WEATHER_IDS } from '../../i18n/chrome';
import { WeatherCondition, WeatherData } from '../../types/app';

const hourLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Colombo' });

function ConditionIcon({ condition, night, className }: { condition: WeatherCondition; night: boolean; className: string }) {
  const Icon =
    condition === 'thunderstorm' ? CloudLightning
    : condition === 'rainy' ? CloudRain
    : condition === 'light_rain' ? CloudDrizzle
    : condition === 'windy' ? Wind
    : condition === 'cloudy' ? Cloud
    : night ? Moon
    : condition === 'partly_cloudy' ? CloudSun
    : Sun;
  return <Icon className={className} strokeWidth={1.7} />;
}

/** Shows the demonstration weather record only. Visual simulation controls never change these values. */
export const PublicWeatherWidget: React.FC<{ weather: WeatherData | null; loading: boolean; error: boolean }> = ({
  weather,
  error,
}) => {
  const { timeOfDay, motionMode } = useEnvironment();
  const { lang } = useLanguage();
  const copy = chrome(lang);
  const night = timeOfDay === 'night';
  const condition = weather?.current.condition ?? 'cloudy';
  const conditionName = copy.weather[WEATHER_IDS.indexOf(condition)];
  const animate = motionMode !== 'essential';

  return (
    <section data-testid="home-forecast" className="nova-glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <MapPin className="h-4 w-4 text-[#83B85C]" />
          {weather ? `${weather.ds_division_name}, ${weather.district_name}` : 'Bulathsinhala, Kalutara'}
        </p>
        <span className="rounded-full border border-[#D8B45A]/70 px-3 py-1 text-xs font-bold tracking-wide text-[#D8B45A]">
          {weather?.simulated_flood ? copy.forecast.simulated : copy.forecast.demo}
        </span>
      </div>

      {error && !weather ? (
        <p role="status" className="mt-3 text-sm">{copy.forecast.unavailable}</p>
      ) : (
        // The loading state keeps the exact layout of the loaded one, so nothing jumps.
        <div aria-busy={!weather} className={`mt-3 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between ${weather ? '' : 'opacity-40'}`}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className={animate ? 'nova-float' : ''}>
              <ConditionIcon condition={condition} night={night} className="h-14 w-14 text-[#D8B45A]" />
            </span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={weather?.current.temp_c ?? 'loading'} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="font-display text-[40px] font-bold leading-none tabular-nums">
                {weather ? weather.current.temp_c : '00.0'}°C
              </motion.span>
            </AnimatePresence>
            <div>
              <p className="text-base font-semibold">{weather ? conditionName : copy.forecast.loading}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-sm opacity-85">
                <span className="inline-flex items-center gap-1"><Droplets className="h-3.5 w-3.5" />{copy.forecast.rain} {weather?.current.rain_mm_hr ?? '—'} mm/h</span>
                <span className="inline-flex items-center gap-1"><Wind className="h-3.5 w-3.5" />{copy.forecast.wind} {weather?.current.wind_kmh ?? '—'} km/h</span>
              </p>
            </div>
          </div>

          <ul aria-label={copy.forecast.next} className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-4">
            {[0, 1, 2, 3].map((i) => {
              const slot = weather?.hourly_72h[i];
              return (
                <li key={i} className="nova-forecast-tile min-w-[76px] rounded-2xl px-3 py-2 text-center">
                  <p className="text-[13px] opacity-75 tabular-nums">{slot ? hourLabel(slot.time_iso) : '—'}</p>
                  <p className="text-base font-bold tabular-nums">{slot ? Math.round(slot.temp_c) : '—'}°</p>
                  <p className="text-[13px] tabular-nums text-[#75B9D4]">{slot ? slot.rain_mm : '—'} mm</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="mt-3 text-[13px] opacity-70">{copy.forecast.source}</p>
    </section>
  );
};
