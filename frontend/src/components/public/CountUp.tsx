import React, { useEffect, useState } from 'react';
import { animate } from 'motion/react';

interface CountUpProps {
  /** Display value, e.g. "12". A value without a leading number is shown as is. */
  value: string;
  reduced: boolean;
  delay?: number;
}

/** Counts a statistic up from 0 once on mount; screen readers always get the final value. */
export const CountUp: React.FC<CountUpProps> = ({ value, reduced, delay = 0 }) => {
  const match = /^(\d+)(.*)$/.exec(value);
  const target = match ? Number(match[1]) : null;
  const suffix = match ? match[2] : '';
  const [shown, setShown] = useState(reduced || target === null ? target : 0);

  useEffect(() => {
    if (reduced || target === null) {
      setShown(target);
      return;
    }
    setShown(0);
    const controls = animate(0, target, {
      duration: 1.4,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    });
    return () => controls.stop();
  }, [target, reduced, delay]);

  if (target === null) return <>{value}</>;
  return (
    <>
      <span aria-hidden="true">{shown}{suffix}</span>
      <span className="sr-only">{value}</span>
    </>
  );
};
