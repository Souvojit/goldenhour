// Shared Framer Motion physics & easing curves for the Rescue Life Command Hub.
// Matches DESIGN.md: cubic-bezier(0.22, 1, 0.36, 1) decelerated clinical motion.

export const EASE_CLINICAL = [0.22, 1, 0.36, 1];
export const EASE_EXIT = [0.4, 0, 1, 1];

export const SPRING_TACTILE = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.7,
};

export const SPRING_SOFT = {
  type: 'spring',
  stiffness: 240,
  damping: 26,
  mass: 0.9,
};

export const staggerContainer = (staggerChildren = 0.06, delayChildren = 0.04) => ({
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren,
      delayChildren,
    },
  },
});

export const fadeUpItem = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.48,
      ease: EASE_CLINICAL,
    },
  },
  exit: {
    opacity: 0,
    y: -10,
    transition: {
      duration: 0.24,
      ease: EASE_EXIT,
    },
  },
};

export const slideDownBanner = {
  hidden: { opacity: 0, y: -14, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.38,
      ease: EASE_CLINICAL,
    },
  },
  exit: {
    opacity: 0,
    y: -12,
    scale: 0.98,
    transition: {
      duration: 0.26,
      ease: EASE_EXIT,
    },
  },
};

export const scaleInCard = {
  hidden: { opacity: 0, y: 20, scale: 0.975 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.52,
      ease: EASE_CLINICAL,
    },
  },
};

export const rowItem = {
  hidden: { opacity: 0, x: -8 },
  visible: (index = 0) => ({
    opacity: 1,
    x: 0,
    transition: {
      duration: 0.36,
      delay: Math.min(index * 0.045, 0.36),
      ease: EASE_CLINICAL,
    },
  }),
  exit: {
    opacity: 0,
    x: 10,
    transition: {
      duration: 0.2,
      ease: EASE_EXIT,
    },
  },
};
