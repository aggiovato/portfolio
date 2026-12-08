import { describe, expect, it } from 'vitest';
import {
  createDeck,
  hitTest,
  isGone,
  rockShape,
  seeded,
  spawn,
  step,
  trailDots,
  type Meteor,
  type Sky,
} from '../../src/lib/meteors/meteors';

// The 1440×900 home: text up to x≈840, Jupiter centred on (1358, 400) with R≈403.
const aSky = (patch: Partial<Sky> = {}): Sky => ({
  width: 1440,
  height: 820,
  textRight: 840,
  planet: { c: { x: 1358, y: 400 }, R: 403 },
  avoid: [],
  ...patch,
});

const fly = (m: Meteor, sky: Sky, seconds = 40) => {
  const path = [{ ...m.pos }];
  for (let t = 0; t < seconds && !isGone(m, sky); t += 1 / 60) {
    step(m, sky.planet, 1 / 60);
    path.push({ ...m.pos });
  }
  return path;
};

describe('meteorite spawn and flight', () => {
  it('starts above the text-free sky and approaches the planet from both directions', () => {
    const directions = new Set<number>();
    for (let seed = 1; seed < 40; seed++) {
      const sky = aSky();
      const m = spawn('a', sky, seeded(seed));
      if (!m) throw new Error('no meteorite');
      expect(m.pos.y).toBeLessThan(0);
      expect(m.pos.x - m.size / 2).toBeGreaterThanOrEqual(sky.textRight + 48);
      directions.add(Math.sign(m.vel.x));
      expect(m.vel.y).toBeGreaterThan(0);
    }
    expect(directions).toEqual(new Set([-1, 1]));
  });

  it('never crosses the text column and disappears behind the planet, faster than it came', () => {
    for (let seed = 1; seed < 40; seed++) {
      const sky = aSky();
      const m = spawn('a', sky, seeded(seed))!;
      const v0 = Math.hypot(m.vel.x, m.vel.y);
      const path = fly(m, sky);
      expect(Math.min(...path.map((p) => p.x))).toBeGreaterThan(sky.textRight + 48);
      const d = Math.hypot(m.pos.x - sky.planet.c.x, m.pos.y - sky.planet.c.y);
      expect(d).toBeLessThan(sky.planet.R);
      expect(Math.hypot(m.vel.x, m.vel.y)).toBeGreaterThan(v0 * 1.3);
      // Visible long enough to be clicked.
      expect(m.age).toBeGreaterThan(4);
    }
  });

  it('keeps clear of the rocket and gives up when the text reaches the planet', () => {
    const rocket = { x: 1358 - 403 * 0.78, y: 400 - 403 * 0.62 };
    for (let seed = 1; seed < 20; seed++) {
      const sky = aSky({ avoid: [rocket] });
      const m = spawn('a', sky, seeded(seed));
      if (!m) continue;
      const path = fly(m, sky);
      const end = path.at(-1)!;
      expect(Math.hypot(end.x - rocket.x, end.y - rocket.y)).toBeGreaterThan(40);
    }
    expect(spawn('a', aSky({ textRight: 1300 }), seeded(3))).toBeNull();
  });

  it('is only hit outside the planet, where it can be seen', () => {
    const sky = aSky();
    const m = spawn('a', sky, seeded(5))!;
    m.pos = { x: 900, y: 120 };
    expect(hitTest({ x: 905, y: 118 }, [m], sky.planet)?.id).toBe('a');
    expect(hitTest({ x: 990, y: 120 }, [m], sky.planet)).toBeUndefined();
    m.pos = { x: 1000, y: 300 }; // inside the disc: hidden
    expect(hitTest({ x: 1000, y: 300 }, [m], sky.planet)).toBeUndefined();
  });

  it('leaves dotted trail points every 10 px behind it', () => {
    const sky = aSky();
    const m = spawn('a', sky, seeded(9))!;
    for (let i = 0; i < 180; i++) step(m, sky.planet, 1 / 60);
    const dots = trailDots(m);
    expect(dots).toHaveLength(6);
    for (let i = 1; i < dots.length; i++) {
      const gap = Math.hypot(dots[i]!.x - dots[i - 1]!.x, dots[i]!.y - dots[i - 1]!.y);
      expect(gap).toBeGreaterThan(8);
      expect(gap).toBeLessThan(10.5);
    }
  });
});

describe('logo deck', () => {
  it('shows every logo once per round and never repeats across rounds', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const next = createDeck(ids, seeded(2));
    const drawn = Array.from({ length: 12 }, next);
    for (let round = 0; round < 3; round++) {
      expect([...drawn.slice(round * 4, round * 4 + 4)].sort()).toEqual(ids);
    }
    for (let i = 1; i < drawn.length; i++) expect(drawn[i]).not.toBe(drawn[i - 1]);
  });
});

describe('rock shape', () => {
  it('is stable for a seed, different between seeds, and stays in its box', () => {
    expect(rockShape(11)).toEqual(rockShape(11));
    expect(rockShape(11).outline).not.toBe(rockShape(12).outline);
    const numbers = rockShape(11)
      .outline.match(/-?\d+(\.\d+)?/g)!
      .map(Number);
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThanOrEqual(120);
  });
});
