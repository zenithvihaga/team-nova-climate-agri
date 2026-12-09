import React from 'react';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';
import { CloudRain, ListChecks, MapPin, ScanSearch, ShieldCheck, Sprout } from 'lucide-react';
import type { HomeCopy } from '../../i18n/home';
import { useEnvironment } from '../../context/EnvironmentContext';
import { glassGlowFor } from '../LiquidGlassCard';
import { useGlassSpotlight } from './useGlassSpotlight';
import { FLOAT_LOOP, FLOAT_SPRING, TACTILE_SPRING } from './motionPresets';

const ICONS = [
  <CloudRain key="weather" className="h-5 w-5 text-[#75B9D4]" strokeWidth={1.9} />,
  <ScanSearch key="ai" className="h-5 w-5 text-[#83B85C]" strokeWidth={1.9} />,
  <ListChecks key="tasks" className="h-5 w-5 text-[#D8B45A]" strokeWidth={1.9} />,
  <ShieldCheck key="triage" className="h-5 w-5 text-[#75B9D4]" strokeWidth={1.9} />,
];

// Same thresholds as riskColor() in RiskMap: green < 40, yellow 40-79, red >= 80.
const RISK_BANDS = [
  { color: '#16a34a', share: 40 },
  { color: '#eab308', share: 40 },
  { color: '#dc2626', share: 20 },
];

/** "Your field, at a glance": the overview card shown directly below the hero. */
export const FieldGlance: React.FC<{ copy: HomeCopy['snapshot']; reduced: boolean }> = ({ copy, reduced }) => {
  const inView = { once: true, amount: 0.25 } as const;
  const { crop } = useEnvironment();
  const cardRef = useGlassSpotlight<HTMLDivElement>(!reduced);
  // Scroll-linked depth: the card rises and settles as its top travels up the lower part of the screen.
  const { scrollYProgress } = useScroll({ target: cardRef, offset: ['start end', 'start 0.55'] });
  const springy = useSpring(scrollYProgress, { stiffness: 110, damping: 20, mass: 0.9 });
  const cardY = useTransform(springy, [0, 1], [50, 0]);
  const cardScale = useTransform(springy, [0, 1], [0.96, 1]);
  const cardOpacity = useTransform(springy, [0, 0.6], [0, 1]);

  return (
    <section aria-labelledby="glance-title" data-testid="field-glance" className="nova-glance-band relative overflow-hidden px-4 py-16 sm:px-6 sm:py-20">
      {!reduced && (
        <>
          <motion.div
            aria-hidden="true"
            className="nova-glow-orb pointer-events-none absolute -left-24 top-10 h-72 w-72 sm:h-96 sm:w-96"
            animate={{ y: [-6, 6, -6] }}
            transition={FLOAT_LOOP}
          />
          <motion.div
            aria-hidden="true"
            className="nova-glow-orb pointer-events-none absolute -right-20 bottom-6 h-64 w-64 sm:h-80 sm:w-80"
            animate={{ y: [-6, 6, -6] }}
            transition={{ ...FLOAT_LOOP, delay: 1.6 }}
          />
        </>
      )}
      <motion.div
        ref={cardRef}
        style={reduced ? undefined : { y: cardY, scale: cardScale, opacity: cardOpacity }}
        className="nova-glance-card relative mx-auto max-w-4xl overflow-hidden rounded-3xl p-5 sm:p-8"
      >
        {/* LiquidGlassCard specular light and top glass edge, following the pointer. */}
        {!reduced && (
          <div
            aria-hidden="true"
            className="nova-glass-spot pointer-events-none absolute inset-0"
            style={{ '--glass-glow': glassGlowFor(crop) } as React.CSSProperties}
          />
        )}
        <div aria-hidden="true" className="nova-glass-edge pointer-events-none absolute inset-x-0 top-0 h-px" />
        <div className="relative z-10">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="glance-title" className="nova-heading-3 text-xl sm:text-2xl">{copy.title}</h2>
            <p className="mt-1 text-sm leading-snug opacity-70 sm:text-[15px]">{copy.subtitle}</p>
          </div>
          <motion.span
            aria-hidden="true"
            className="nova-brand-mark nova-glance-badge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
            animate={reduced ? undefined : { y: [-6, 6, -6] }}
            transition={FLOAT_LOOP}
          >
            <Sprout className="h-6 w-6 text-white" />
          </motion.span>
        </div>

        <ul className="mt-7 grid gap-3">
          {copy.items.map(([title, body], index) => (
            <motion.li
              key={title}
              initial={reduced ? false : { opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0, transition: { ...FLOAT_SPRING, delay: reduced ? 0 : 0.1 + index * 0.08 } }}
              whileHover={reduced ? undefined : { y: -3, transition: TACTILE_SPRING }}
              viewport={inView}
              className="nova-glance-row flex items-start gap-4 rounded-2xl p-4"
            >
              <span aria-hidden="true" className="nova-icon-tile nova-glance-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
                {ICONS[index]}
              </span>
              <span className="min-w-0">
                <span className="block text-base font-semibold leading-snug">{title}</span>
                <span className="mt-0.5 block text-sm leading-snug opacity-70">{body}</span>
              </span>
            </motion.li>
          ))}
        </ul>

        <motion.div
          initial={reduced ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={inView}
          transition={{ ...FLOAT_SPRING, delay: reduced ? 0 : 0.42 }}
          className="nova-snapshot-row mt-4 rounded-2xl p-4 sm:p-5"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.12em] opacity-70">{copy.riskTitle}</p>
          <motion.div
            aria-hidden="true"
            className="mt-3 flex h-2.5 gap-1 overflow-hidden rounded-full"
            initial={reduced ? false : 'hidden'}
            whileInView="show"
            viewport={inView}
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.12, delayChildren: reduced ? 0 : 0.6 } } }}
          >
            {/* Each band springs out to its share, left to right: Normal, Watch, High. */}
            {RISK_BANDS.map((band) => (
              <motion.span
                key={band.color}
                className="h-full origin-left rounded-full"
                style={{ background: band.color, flexGrow: band.share }}
                variants={{ hidden: { scaleX: 0, opacity: 0.4 }, show: { scaleX: 1, opacity: 1, transition: FLOAT_SPRING } }}
              />
            ))}
          </motion.div>
          <ul className="mt-3 grid gap-1.5 text-[13px] sm:grid-cols-3 sm:gap-3 sm:text-sm">
            {copy.risk.map((label, index) => (
              <li key={label} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: RISK_BANDS[index].color, boxShadow: `0 0 10px ${RISK_BANDS[index].color}` }} />
                <span className="opacity-85">{label}</span>
              </li>
            ))}
          </ul>
        </motion.div>

        <p className="mt-6 flex items-center gap-2 text-sm font-medium opacity-75">
          <MapPin className="h-4 w-4 shrink-0 text-[#83B85C]" />
          {copy.coverage}
        </p>
        </div>
      </motion.div>
    </section>
  );
};
