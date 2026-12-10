/** Weightless spring shared by the public homepage entrances and interactions. */
export const FLOAT_SPRING = { type: 'spring', stiffness: 110, damping: 20, mass: 0.9 } as const;

/** Snappier spring for hover and press feedback on buttons and rows. */
export const TACTILE_SPRING = { type: 'spring', stiffness: 380, damping: 24, mass: 0.6 } as const;

/** Slow continuous drift for badges and ambient glow orbs. */
export const FLOAT_LOOP = { duration: 4.5, repeat: Infinity, ease: 'easeInOut' } as const;
