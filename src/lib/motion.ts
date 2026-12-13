import type { Transition, Variants } from "motion/react";

/**
 * Motion for the whole app comes from here: one easing curve and three durations.
 * Feedback is quick, entrances are a little slower, exits are faster than entrances.
 * Only opacity and transform are animated. MotionConfig in App turns it all down for
 * people who ask their system for reduced motion.
 */
export const EASE = [0.22, 1, 0.36, 1] as const;
export const DUR = { fast: 0.14, base: 0.22, slow: 0.38 } as const;

export const enter: Transition = { duration: DUR.slow, ease: EASE };
export const leave: Transition = { duration: DUR.fast, ease: EASE };
export const feedback: Transition = { duration: DUR.fast, ease: EASE };

/** Tab-to-tab page change: a short fade and rise in, a quicker fade out. */
export const pageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: enter },
  exit: { opacity: 0, y: -4, transition: leave },
};

/** Popovers and menus: fade and rise a few pixels from where they open. */
export const popoverVariants: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: DUR.base, ease: EASE } },
  exit: { opacity: 0, y: -4, scale: 0.985, transition: leave },
};

/** Dialogs and bottom sheets. */
export const scrimVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: DUR.base, ease: EASE } },
  exit: { opacity: 0, transition: leave },
};

/** Small stagger for the first paint of a list. Capped so long lists do not drag. */
export const staggerDelay = (index: number, step = 0.04, max = 8) => Math.min(index, max) * step;
