import React, { useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { usePlayback } from '../../environment/playback';
import { photoSrc, SCENES } from '../../environment/scenes';
import { chrome } from '../../i18n/chrome';
import { useScrollStory } from './useScrollStory';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { useEnvironment } from '../../context/EnvironmentContext';
import { useLanguage } from '../../context/LanguageContext';
import { HOME_COPY } from '../../i18n/home';
import { FocusDepthGroup, LiquidGlassCard } from '../LiquidGlassCard';
import { CropBotanicalAsset } from '../botanical/CropBotanicalAsset';

const CROPS = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'] as const;

const Section: React.FC<{ id?: string; tinted?: boolean; children: React.ReactNode }> = ({ id, tinted, children }) => (
  <section id={id} className={`relative z-10 scroll-mt-20 ${id === 'climate' ? '' : tinted ? 'nova-section-tint' : 'nova-section'}`}>
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">{children}</div>
  </section>
);

const Heading: React.FC<{ title: string; body?: string; eyebrow?: string }> = ({ title, body, eyebrow }) => (
  <div data-reveal="left" className="mb-8 max-w-3xl">
    {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#D8B45A]">{eyebrow}</p>}
    <h2 className="font-display text-2xl font-bold sm:text-4xl">{title}</h2>
    {body && <p className="mt-3 text-base leading-relaxed opacity-85">{body}</p>}
  </div>
);

const Cards: React.FC<{ items: Array<[string, string]>; columns?: string; numbered?: boolean }> = ({
  items,
  columns = 'sm:grid-cols-2 lg:grid-cols-4',
  numbered,
}) => (
  <FocusDepthGroup className={`grid gap-4 ${columns}`}>
    {items.map(([title, body], index) => (
      <div key={title} data-reveal="up" className="h-full">
      <LiquidGlassCard className="h-full p-5" elevationSize="small">
        {numbered && <p className="mb-2 font-mono-tabular text-sm font-bold text-[#83B85C]">0{index + 1}</p>}
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed opacity-85">{body}</p>
      </LiquidGlassCard>
      </div>
    ))}
  </FocusDepthGroup>
);

export const HomeSections: React.FC<{
  onRegisterFarmer: () => void;
  onOfficerSignIn: () => void;
  onStartDemo: () => void;
}> = ({ onRegisterFarmer, onOfficerSignIn, onStartDemo }) => {
  const { lang, t } = useLanguage();
  const c = HOME_COPY[lang];
  const names = chrome(lang);
  const { select } = usePlayback();
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedByOs = useReducedMotion();
  const { weather, timeOfDay, crop, setWeather, setTimeOfDay, setCrop, resetToAutoEnvironment, environmentSource, motionMode } =
    useEnvironment();
  useScrollStory(rootRef, motionMode !== 'essential' && !reducedByOs);

  const showScene = (index: number) => {
    select(index);
    window.scrollTo({ top: 0, behavior: reducedByOs ? 'auto' : 'smooth' });
  };

  const chip = (active: boolean) =>
    `min-h-11 rounded-xl border px-4 text-sm font-medium transition ${
      active ? '-translate-y-0.5 border-[#83B85C] bg-[#168B61] text-white shadow-lg' : 'border-current/20 hover:-translate-y-0.5'
    }`;

  return (
    <div ref={rootRef} data-testid="home-sections">
      <Section id="about">
        <Heading eyebrow={c.about.eyebrow} title={c.about.title} body={c.about.body} />
        <div className="flex flex-wrap gap-3">
          {CROPS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={crop === id}
              onClick={() => setCrop(id, true)}
              className={`flex min-h-24 w-24 flex-col items-center justify-center gap-1 ${chip(crop === id)} !px-2`}
            >
              <CropBotanicalAsset cropId={id} size="sm" animated={false} />
              <span className="text-xs capitalize">{id}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section tinted>
        <Heading title={c.challenges.title} />
        <Cards items={c.challenges.items} />
      </Section>

      <Section>
        <Heading title={c.solution.title} body={c.solution.body} />
        <Cards items={c.solution.steps} columns="md:grid-cols-3" numbered />
      </Section>

      <Section id="purpose" tinted>
        <Heading title={c.direction.title} />
        <Cards
          columns="md:grid-cols-3"
          items={[
            [t('goal_title'), t('goal_body')],
            [t('vision_title'), t('vision_body')],
            [t('mission_title'), t('mission_body')],
          ]}
        />
      </Section>

      <Section id="features">
        <Heading title={c.farmer.title} />
        <Cards items={c.farmer.items} />
        <div className="mt-12">
          <Heading title={c.officer.title} />
          <Cards items={c.officer.items} />
        </div>
      </Section>

      <Section id="climate">
        <div className="nova-climate-panel">
        <Heading title={c.climate.title} body={c.climate.body} />
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={c.climate.weather}>
            <span className="w-full text-xs font-semibold uppercase opacity-70 sm:w-32">{c.climate.weather}</span>
            {(['sunny', 'windy', 'light_rain', 'thunderstorm'] as const).map((w) => (
              <button key={w} type="button" aria-pressed={weather === w} onClick={() => setWeather(w, true)} className={chip(weather === w)}>
                {c.climate.w[w]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={c.climate.time}>
            <span className="w-full text-xs font-semibold uppercase opacity-70 sm:w-32">{c.climate.time}</span>
            {(['morning', 'midday', 'evening', 'night'] as const).map((time) => (
              <button key={time} type="button" aria-pressed={timeOfDay === time} onClick={() => setTimeOfDay(time, true)} className={chip(timeOfDay === time)}>
                {c.climate.t[time]}
              </button>
            ))}
          </div>
          {environmentSource === 'manual_simulation' && (
            <button type="button" onClick={resetToAutoEnvironment} className={`inline-flex items-center gap-2 ${chip(false)}`}>
              <RotateCcw className="h-4 w-4" />
              {c.climate.auto}
            </button>
          )}
          <p className="text-xs font-semibold text-[#D8B45A]">{c.climate.note}</p>
        </div>
        </div>
        {/* A clear window onto the living field. */}
        <div aria-hidden="true" data-testid="field-window" className="nova-field-window" />
      </Section>

      <Section id="heritage">
        <Heading title={names.heritage.title} body={names.heritage.body} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SCENES.map((scene, index) =>
            scene.photo ? (
              <figure key={scene.id} data-reveal="zoom" className="nova-glass-panel overflow-hidden rounded-3xl">
                <button type="button" onClick={() => showScene(index)} aria-label={`${names.heritage.view}: ${scene.title[lang]}`} className="group block w-full overflow-hidden">
                  <img src={photoSrc(scene.photo, 828)} alt={`${scene.title[lang]}, ${scene.place[lang]}`} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                </button>
                <figcaption className="p-4">
                  <p className="font-display text-lg font-semibold">{scene.title[lang]}</p>
                  <p className="text-sm opacity-80">{scene.place[lang]}</p>
                  {scene.credit && (
                    <p className="mt-1 text-xs opacity-70">
                      {names.toolbar.photo}: {scene.credit.author} ·{' '}
                      <a href={scene.credit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{scene.credit.license}</a>
                    </p>
                  )}
                </figcaption>
              </figure>
            ) : null
          )}
        </div>
        <p className="mt-4 text-sm">
          <a href="/scenes/ATTRIBUTION.md" target="_blank" rel="noreferrer" className="underline underline-offset-4">{names.heritage.credits}</a>
        </p>
      </Section>

      <Section id="ai">
        <Heading title={c.ai.title} body={c.ai.body} />
        <Cards items={c.ai.items} columns="md:grid-cols-3" />
        <p className="mt-4 text-xs font-semibold text-[#D8B45A]">{c.ai.status}</p>
      </Section>

      <Section tinted>
        <Heading title={c.responsible.title} />
        <Cards items={c.responsible.items} />
      </Section>

      <Section>
        <Heading title={c.preview.title} body={c.preview.body} />
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { title: c.preview.farmer, action: onStartDemo, bars: [72, 48, 86, 60] },
            { title: c.preview.officer, action: onOfficerSignIn, bars: [40, 78, 55, 90] },
          ].map((panel) => (
            <div key={panel.title} data-reveal="zoom">
            <LiquidGlassCard className="p-5" onClick={panel.action} ariaLabel={panel.title}>
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold">{panel.title}</h3>
                <span className="rounded-full border border-[#D8B45A]/60 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#D8B45A]">
                  {c.preview.sample}
                </span>
              </div>
              <div aria-hidden="true" className="mt-4 flex h-28 items-end gap-3">
                {panel.bars.map((height, i) => (
                  <span key={i} className="nova-preview-bar flex-1 rounded-t-lg bg-gradient-to-t from-[#168B61] to-[#83B85C]" style={{ height: `${height}%`, animationDelay: `${i * 0.3}s` }} />
                ))}
              </div>
            </LiquidGlassCard>
            </div>
          ))}
        </div>
      </Section>

      <Section id="team" tinted>
        <Heading title={c.team.title} body={c.team.body} />
        <Cards
          columns="md:grid-cols-3"
          items={[
            [t('team_pillar_1_title'), t('team_pillar_1_body')],
            [t('team_pillar_2_title'), t('team_pillar_2_body')],
            [t('team_pillar_3_title'), t('team_pillar_3_body')],
          ]}
        />
      </Section>

      <Section>
        <div className="text-center">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">{c.cta.title}</h2>
          <p className="mx-auto mt-3 max-w-xl opacity-85">{c.cta.body}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onRegisterFarmer} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white transition hover:-translate-y-0.5">
              {c.cta.farmer}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button type="button" onClick={onOfficerSignIn} className={chip(false)}>{c.cta.officer}</button>
            <button type="button" onClick={onStartDemo} className={chip(false)}>{c.cta.demo}</button>
          </div>
        </div>
      </Section>
    </div>
  );
};
