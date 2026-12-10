import React, { useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { ArrowRight, Check, CloudRain, Leaf, LifeBuoy, ScanSearch, ShieldCheck, Sprout } from 'lucide-react';
import { useEnvironment } from '../../context/EnvironmentContext';
import { useLanguage } from '../../context/LanguageContext';
import { HOME_COPY } from '../../i18n/home';
import { FocusDepthGroup, LiquidGlassCard } from '../LiquidGlassCard';
import { useScrollStory } from './useScrollStory';

const CAPABILITY_ICONS = [CloudRain, ScanSearch, LifeBuoy, Leaf] as const;
const CAPABILITY_TONES = ['text-[#75B9D4]', 'text-[#83B85C]', 'text-rose-300', 'text-[#D8B45A]'] as const;

const SectionHeading: React.FC<{ id: string; eyebrow: string; title: string; body: string; center?: boolean }> = ({
  id,
  eyebrow,
  title,
  body,
  center,
}) => (
  <div data-reveal="up" className={`mb-10 max-w-2xl sm:mb-12 ${center ? 'mx-auto text-center' : ''}`}>
    <p className="nova-eyebrow">{eyebrow}</p>
    <h2 id={id} className="nova-heading-2 mt-4">{title}</h2>
    <p className="mt-4 text-base leading-relaxed opacity-80 sm:text-lg">{body}</p>
  </div>
);

export const HomeSections: React.FC<{
  onRegisterFarmer: () => void;
  onFarmerSignIn: () => void;
  onOfficerSignIn: () => void;
}> = ({ onRegisterFarmer, onFarmerSignIn, onOfficerSignIn }) => {
  const { lang } = useLanguage();
  const c = HOME_COPY[lang];
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedByOs = useReducedMotion();
  const { motionMode } = useEnvironment();
  useScrollStory(rootRef, motionMode !== 'essential' && !reducedByOs);

  return (
    <div ref={rootRef} data-testid="home-sections">
      <section id="features" aria-labelledby="features-title" className="nova-landing-band relative z-10 scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28 lg:px-8">
          <SectionHeading id="features-title" eyebrow={c.capabilities.eyebrow} title={c.capabilities.title} body={c.capabilities.body} />
          {/* Reference liquid glass: pointer tilt and light, hover lift, and siblings recede while one is focused. */}
          <FocusDepthGroup>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
              {c.capabilities.items.map(([title, body], index) => {
                const Icon = CAPABILITY_ICONS[index];
                return (
                  <li key={title} data-reveal="up" className="flex">
                    <LiquidGlassCard className="h-full w-full rounded-3xl p-6" elevationSize="small">
                      <span className="nova-icon-tile flex h-12 w-12 items-center justify-center rounded-2xl">
                        <Icon className={`h-6 w-6 ${CAPABILITY_TONES[index]}`} strokeWidth={1.8} />
                      </span>
                      <h3 className="nova-heading-3 mt-6">{title}</h3>
                      <p className="mt-3 text-[15px] leading-relaxed opacity-75">{body}</p>
                    </LiquidGlassCard>
                  </li>
                );
              })}
            </ul>
          </FocusDepthGroup>
        </div>
      </section>

      <section id="portals" aria-labelledby="portals-title" className="nova-landing-band-alt relative z-10 scroll-mt-20">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28 lg:px-8">
          <SectionHeading id="portals-title" eyebrow={c.portals.eyebrow} title={c.portals.title} body={c.portals.body} center />

          <FocusDepthGroup className="grid gap-5 lg:grid-cols-2 lg:gap-6">
            <article data-reveal="up" className="flex">
              <LiquidGlassCard className="nova-landing-card-accent h-full w-full rounded-3xl p-6 sm:p-8" emphasis="elevated" elevationSize="standard">
              <div className="flex items-center gap-3">
                <span className="nova-brand-mark flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                  <Sprout className="h-6 w-6 text-white" />
                </span>
                <div className="min-w-0">
                  <h3 className="nova-heading-3">{c.portals.farmer.title}</h3>
                  <p className="mt-0.5 text-sm opacity-75">{c.portals.farmer.tagline}</p>
                </div>
              </div>
              <ul className="mt-7 grid gap-3">
                {c.portals.farmer.items.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[15px] leading-snug">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#83B85C]" strokeWidth={2.2} />
                    <span className="opacity-90">{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
                <button
                  type="button"
                  onClick={onRegisterFarmer}
                  className="nova-btn-primary inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold"
                >
                  {c.portals.farmer.cta}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button type="button" onClick={onFarmerSignIn} className="min-h-12 text-sm font-semibold underline-offset-4 opacity-85 hover:underline hover:opacity-100">
                  {c.portals.farmer.alt}
                </button>
              </div>
              </LiquidGlassCard>
            </article>

            <article data-reveal="up" className="flex">
              <LiquidGlassCard className="h-full w-full rounded-3xl p-6 sm:p-8" elevationSize="standard">
              <div className="flex items-center gap-3">
                <span className="nova-icon-tile flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                  <ShieldCheck className="h-6 w-6 text-[#75B9D4]" />
                </span>
                <div className="min-w-0">
                  <h3 className="nova-heading-3">{c.portals.officer.title}</h3>
                  <p className="mt-0.5 text-sm opacity-75">{c.portals.officer.tagline}</p>
                </div>
              </div>
              <ul className="mt-7 grid gap-3">
                {c.portals.officer.items.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-[15px] leading-snug">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#75B9D4]" strokeWidth={2.2} />
                    <span className="opacity-90">{item}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                <button
                  type="button"
                  onClick={onOfficerSignIn}
                  className="nova-btn-ghost inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold"
                >
                  {c.portals.officer.cta}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              </LiquidGlassCard>
            </article>
          </FocusDepthGroup>
        </div>
      </section>
    </div>
  );
};
