/**
 * Hero meteorites (HeroMeteors.astro, src/scripts/hero/meteors.ts): pure geometry and physics, no
 * DOM, unit-tested on their own. Everything in hero pixels and seconds.
 *
 * - A meteorite falls from different points on the top edge towards Jupiter's upper limb, through the strip of sky
 *   between the text and the planet, and disappears behind the disc (the layer sits under it).
 * - Gravity is the rocket's law (a = GM/r², src/lib/flight/gravity.ts) with GM solved per meteorite
 *   so it reaches the limb ~1.6× faster than it entered: farther objects look slower, not lighter.
 * - Smaller means farther: slower and spinning faster, like real parallax.
 */
import type { Body, Vec } from '../flight/gravity';

export type Rng = () => number;

/** Sizes in px; the speed and spin of each depth come with it. */
export const SIZES = [32, 44, 60] as const;
const SPEED: Record<(typeof SIZES)[number], number> = { 32: 24, 44: 32, 60: 40 };
const SPIN: Record<(typeof SIZES)[number], number> = { 32: 14, 44: 10, 60: 6 };
/** Speed at the limb over speed at entry. */
const SPEED_UP = 1.6;
/** Where on the limb they may disappear: degrees, screen axes (y down), upper-left quadrant. */
const LIMB_FROM = 188;
const LIMB_TO = 268;

export interface Meteor {
  id: string;
  size: (typeof SIZES)[number];
  seed: number;
  pos: Vec;
  vel: Vec;
  gm: number;
  /** Body rotation in degrees and its speed (deg/s); the light and the logo do not turn. */
  angle: number;
  spin: number;
  age: number;
  /** Recent positions, newest first, for the dotted trail. */
  history: Vec[];
}

export interface Sky {
  width: number;
  height: number;
  /** Right edge of the text column: meteorites never start over it. */
  textRight: number;
  planet: Body;
  /** Points to keep clear (the rocket), with the distance to keep. */
  avoid: Vec[];
}

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

/** A shuffled order that only repeats a logo once every logo has passed. */
export function createDeck<T>(items: readonly T[], rng: Rng): () => T {
  let queue: T[] = [];
  let last: T | undefined;
  return () => {
    if (queue.length === 0) {
      queue = [...items];
      for (let i = queue.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [queue[i], queue[j]] = [queue[j]!, queue[i]!];
      }
      // A new round never starts with the logo that closed the previous one.
      if (queue.length > 1 && queue[0] === last) queue.push(queue.shift()!);
    }
    last = queue.shift()!;
    return last;
  };
}

/**
 * A new meteorite heading for the limb, or null when the sky has no room for it (the text reaches
 * the planet, or every limb point is next to the rocket).
 */
export function spawn(id: string, sky: Sky, rng: Rng): Meteor | null {
  const { planet } = sky;
  const size = pick(SIZES, rng);
  const preferRight = rng() < 0.35;
  for (let attempt = 0; attempt < 12; attempt++) {
    const deg = LIMB_FROM + rng() * (LIMB_TO - LIMB_FROM);
    const a = (deg * Math.PI) / 180;
    const target = { x: planet.c.x + Math.cos(a) * planet.R, y: planet.c.y + Math.sin(a) * planet.R };
    if (target.y < size || sky.avoid.some((p) => dist(p, target) < 70)) continue;
    // Either side of the target can supply a diagonal approach through the open sky.
    const textEdge = sky.textRight + 48 + size / 2;
    const fromRight = preferRight && attempt < 6;
    const from = fromRight ? Math.max(textEdge, target.x + 55) : textEdge;
    const to = Math.min(fromRight ? target.x + 240 : target.x - 45, sky.width - size);
    if (to <= from) continue;
    const pos = { x: from + rng() * (to - from), y: -size / 2 - 2 };
    const r0 = dist(pos, planet.c);
    if (r0 <= planet.R + size / 2) continue;
    // Skip targets on the far side of the disc from this entry point.
    if ((pos.x - target.x) * (target.x - planet.c.x) + (pos.y - target.y) * (target.y - planet.c.y) <= 0)
      continue;
    const v0 = SPEED[size];
    const d = dist(pos, target);
    // Long enough in view to be noticed and clicked (~4.5 s at the mean speed).
    if (d < v0 * 5.5) continue;
    // Energy: v_limb² − v0² = 2·GM·(1/R − 1/r0).
    const gm = ((SPEED_UP ** 2 - 1) * v0 * v0) / (2 * (1 / planet.R - 1 / r0));
    const meteor = {
      id,
      size,
      seed: 1 + Math.floor(rng() * 9999),
      pos,
      vel: { x: ((target.x - pos.x) / d) * v0, y: ((target.y - pos.y) / d) * v0 },
      gm,
      angle: rng() * 360,
      spin: SPIN[size] * (rng() < 0.5 ? -1 : 1),
      age: 0,
      history: [],
    };
    // Gravity bends the path away from the straight line to the target. Check the actual pass.
    const probe = { ...meteor, pos: { ...meteor.pos }, vel: { ...meteor.vel }, history: [] };
    while (!isGone(probe, sky)) {
      if (probe.pos.x < textEdge || sky.avoid.some((p) => dist(p, probe.pos) < 40)) break;
      step(probe, planet, 1 / 60);
    }
    if (probe.age > 4 && dist(probe.pos, planet.c) < planet.R - size / 2) return meteor;
  }
  return null;
}

/** Advances a meteorite by `dt` seconds (semi-implicit Euler, like the rocket). */
export function step(m: Meteor, planet: Body, dt: number): void {
  const dx = planet.c.x - m.pos.x;
  const dy = planet.c.y - m.pos.y;
  const r2 = dx * dx + dy * dy;
  const k = m.gm / (r2 * Math.sqrt(r2));
  m.vel.x += dx * k * dt;
  m.vel.y += dy * k * dt;
  // The trail keeps the last ~120 px flown, one point every 2 px whatever the frame rate.
  const last = m.history[0];
  if (!last || dist(last, m.pos) >= 2) {
    m.history.unshift({ ...m.pos });
    if (m.history.length > 60) m.history.pop();
  }
  m.pos.x += m.vel.x * dt;
  m.pos.y += m.vel.y * dt;
  m.angle = (m.angle + m.spin * dt) % 360;
  m.age += dt;
}

/** Gone: wholly behind the planet, out of the hero, or lost for too long. */
export function isGone(m: Meteor, sky: Pick<Sky, 'width' | 'height' | 'planet'>): boolean {
  return (
    dist(m.pos, sky.planet.c) < sky.planet.R - m.size / 2 ||
    m.pos.x > sky.width + m.size ||
    m.pos.y > sky.height + m.size ||
    m.age > 40
  );
}

/** The meteorite under a point, if any. The planet hides what is behind it, so it is never a hit. */
export function hitTest(p: Vec, meteors: readonly Meteor[], planet: Body): Meteor | undefined {
  if (dist(p, planet.c) < planet.R) return undefined;
  return meteors.find((m) => dist(p, m.pos) <= m.size / 2 + 6);
}

/** Points every `gap` px along the path already flown (newest first), for the dotted trail. */
export function trailDots(m: Meteor, count = 6, gap = 10): Vec[] {
  const dots: Vec[] = [];
  let walked = 0;
  let next = m.size / 2 + 4;
  let prev = m.pos;
  for (const p of m.history) {
    const seg = dist(prev, p);
    while (seg > 0 && walked + seg >= next && dots.length < count) {
      const t = (next - walked) / seg;
      dots.push({ x: prev.x + (p.x - prev.x) * t, y: prev.y + (p.y - prev.y) * t });
      next += gap;
    }
    walked += seg;
    prev = p;
  }
  return dots;
}

/** A seeded generator (Park–Miller), so a rock keeps its outline. */
export function seeded(seed: number): Rng {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/**
 * The «Basalto» outline in a 120-unit box centred on (60, 60): an irregular rock (13 points with
 * radial noise, smoothed as a closed Catmull-Rom curve) and five craters towards its edge.
 */
export function rockShape(seed: number): {
  outline: string;
  craters: { x: number; y: number; rx: number; ry: number; rot: number }[];
} {
  const rng = seeded(seed);
  const C = 60;
  const R = 48;
  const n = 13;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    const rad = R * (0.72 + rng() * 0.28) * (i % 4 === 0 ? 0.9 : 1);
    pts.push([C + Math.cos(a) * rad, C + Math.sin(a) * rad]);
  }
  const f = (v: number) => v.toFixed(1);
  let outline = `M${f(pts[0]![0])},${f(pts[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    outline +=
      `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ` +
      `${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  const craters = Array.from({ length: 5 }, () => {
    const a = rng() * Math.PI * 2;
    const d = R * (0.42 + rng() * 0.38);
    return {
      x: C + Math.cos(a) * d,
      y: C + Math.sin(a) * d,
      rx: 4 + rng() * 8,
      ry: 3 + rng() * 6,
      rot: rng() * 180,
    };
  });
  return { outline: outline + 'Z', craters };
}
