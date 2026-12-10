import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useEnvironment } from '../context/EnvironmentContext';

interface BubbleSpringRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  staggerChildren?: boolean;
}

export const BubbleSpringReveal: React.FC<BubbleSpringRevealProps> = ({
  children,
  className = '',
  delay = 0,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const { motionMode } = useEnvironment();
  const isEssential = motionMode === 'essential';
  const [phase, setPhase] = useState<'incoming' | 'visible' | 'leaving'>(() =>
    isEssential ? 'visible' : 'incoming'
  );

  useEffect(() => {
    if (isEssential) {
      setPhase('visible');
      return;
    }

    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setPhase('visible');
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setPhase('visible');
          } else if (entry.boundingClientRect.top < 0) {
            setPhase('leaving');
          } else {
            setPhase('incoming');
          }
        }
      },
      { threshold: [0.04, 0.18], rootMargin: '0px 0px -4% 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isEssential]);

  if (isEssential) {
    return <div className={className}>{children}</div>;
  }

  const variants = {
    incoming: {
      opacity: 0.18,
      y: motionMode === 'cinematic' ? 30 : 18,
      scale: motionMode === 'cinematic' ? 0.96 : 0.98,
      filter: motionMode === 'cinematic' ? 'blur(2px)' : 'blur(0px)',
    },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      filter: 'blur(0px)',
    },
    leaving: {
      opacity: 0.56,
      y: motionMode === 'cinematic' ? -10 : -5,
      scale: 0.988,
      filter: motionMode === 'cinematic' ? 'blur(1px)' : 'blur(0px)',
    },
  };

  return (
    <motion.div
      ref={ref}
      initial={false}
      animate={variants[phase]}
      transition={{
        type: 'spring',
        stiffness: 220,
        damping: 24,
        mass: 0.85,
        delay,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
