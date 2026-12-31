/** How long the arrow takes to reach a new space on the board. What goes there comes after it. */
export const ARROW_SECONDS = 0.4;
/** How long a sketch takes to draw itself. */
export const DRAW_SECONDS = 1.6;

/** Whether this person has asked for less movement. Then everything is just there. */
export const prefersStill = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
