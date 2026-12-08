/**
 * State of the gallery's image viewer (zoom, rotation, pan) and its navigation. Pure; the dialog
 * and its gestures are src/scripts/gallery/viewer.ts.
 */

export interface View {
  scale: number;
  /** Rotation in degrees, a multiple of 90. */
  rot: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 6;

export const initialView = (): View => ({ scale: 1, rot: 0, x: 0, y: 0 });

/** Zooms by `factor` within [MIN_ZOOM, MAX_ZOOM]; at or below 1× the image is centred again. */
export function zoomed(view: View, factor: number): View {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.scale * factor));
  return scale <= 1 ? { ...view, scale, x: 0, y: 0 } : { ...view, scale };
}

/** A quarter turn clockwise. */
export const rotated = (view: View): View => ({ ...view, rot: (view.rot + 90) % 360 });

/** Moves the image by a pointer delta; only while zoomed in, as there is nothing to pan otherwise. */
export const panned = (view: View, dx: number, dy: number): View =>
  view.scale > 1 ? { ...view, x: view.x + dx, y: view.y + dy } : view;

/**
 * CSS transform for a view. `fit` scales the laid-out image on top of the zoom, so a quarter turn
 * can fill the canvas (see rotatedFit).
 */
export const viewTransform = (v: View, fit = 1) =>
  `translate(${v.x}px, ${v.y}px) scale(${+(v.scale * fit).toFixed(4)}) rotate(${v.rot}deg)`;

interface Size {
  w: number;
  h: number;
}

/**
 * Extra scale for a quarter-turned image: its laid-out box is sized for the upright image, so a
 * landscape screenshot turned on a portrait phone would stay small (and a tall one would overflow).
 * The rotated box is fitted to the canvas instead.
 */
export function rotatedFit(rot: number, box: Size, area: Size): number {
  if (rot % 180 === 0 || !box.w || !box.h) return 1;
  return Math.min(area.w / box.h, area.h / box.w);
}

export type Swipe = 'prev' | 'next' | 'close';

/** Minimum travel, in CSS pixels, for a drag to count as a swipe. */
export const SWIPE_MIN = 56;

/**
 * What a one-finger drag on the unzoomed image means: sideways to the previous or next image,
 * down to close (as in a phone's photo app). Mostly-diagonal or short drags mean nothing.
 */
export function swipeIntent(dx: number, dy: number): Swipe | null {
  if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > 1.4 * Math.abs(dy)) return dx < 0 ? 'next' : 'prev';
  if (dy >= SWIPE_MIN * 1.6 && dy > 1.4 * Math.abs(dx)) return 'close';
  return null;
}

/** Index `i` wrapped into [0, count): previous from the first is the last, next from the last the first. */
export const wrapIndex = (i: number, count: number) => ((i % count) + count) % count;
