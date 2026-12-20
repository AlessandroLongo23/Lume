import { Platform } from 'react-native';
import { Easing, FadeIn, FadeInDown, FadeInLeft, FadeInRight, FadeOut, LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { duration } from './tokens.generated';

/**
 * Motion for the client app, from the web's motion tokens (DESIGN.md, "The
 * Motion Ladder Rule"): fast 120ms for presses and exits, base 200ms for
 * things appearing, slow 320ms for larger changes, enter 400ms for staged
 * entrances outside the admin app. Ease-out for responses, no bounce, no
 * overshoot, no shimmer. Every animation follows the system's Reduce Motion.
 */
export const ease = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  glide: Easing.bezier(0.2, 0, 0, 1),
};

export const motion = { ...duration, stagger: 45 } as const;

// The web build is only a design preview, and Reanimated's delayed entrances
// take waiting items out of the layout there (rows overlap). Native only.
const native = Platform.OS !== 'web';

/** Content rising 8px into place. `index` staggers items of a list (capped so long lists don't drag). */
export const enterUp = (index = 0, base = 0) =>
  native ? FadeInDown.duration(motion.slow)
    .delay(base + Math.min(index, 8) * motion.stagger)
    .easing(ease.out)
    .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }] })
    .reduceMotion(ReduceMotion.System) : undefined;

export const fadeIn = (delay = 0) => FadeIn.duration(motion.base).delay(delay).easing(ease.out).reduceMotion(ReduceMotion.System);
export const fadeOut = FadeOut.duration(motion.fast).reduceMotion(ReduceMotion.System);

/** Siblings sliding to fill a gap (an appointment cancelled, a filter applied). */
export const layout = LinearTransition.duration(motion.base).easing(ease.inOut).reduceMotion(ReduceMotion.System);

/** A booking step arriving: from the right going forward, from the left going back. */
export const stepIn = (dir: 1 | -1) =>
  native ? (dir > 0 ? FadeInRight : FadeInLeft).duration(motion.slow).easing(ease.out).reduceMotion(ReduceMotion.System) : undefined;
