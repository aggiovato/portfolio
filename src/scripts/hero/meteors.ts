/**
 * Technology meteorites behind Jupiter (progressive enhancement; markup and styles in
 * HeroMeteors.astro, geometry and physics in src/lib/meteors/meteors.ts).
 * - Desktop with a fine pointer and motion allowed only, like the rocket.
 * - The first one arrives after the rocket's entrance; then one every 9–18 s, two at most, never
 *   right after a launch. After MAX_PASSES the sky calms down until the hero leaves the screen and
 *   comes back: no endless motion (styling.md).
 * - Hover stops a rock (a moving target is hard to click); a click stops everything and opens its
 *   card. Esc, the close button or a click elsewhere closes it, and that click never launches the
 *   rocket. The logos load with `import()` the first time a rock flies.
 */
import type { Vec } from '../../lib/flight/gravity';
import {
  createDeck,
  hitTest,
  isGone,
  rockShape,
  spawn,
  step,
  trailDots,
  type Meteor,
  type Sky,
} from '../../lib/meteors/meteors';
import type { HeroFlight } from './flight';

type Facts = Record<string, { what: string; when: string; href: string }>;
type Icon = { name: string; color: string; path: string };

const SVG_NS = 'http://www.w3.org/2000/svg';
const FIRST_MS = 4000;
const GAP_MS = [9000, 18000] as const;
const RETRY_MS = 2500;
const QUIET_AFTER_LAUNCH_MS = 2500;
const MAX_VISIBLE = 3;
const GROUP_GAP_MS = 850;
const MAX_PASSES = 12;
const DOTS = 6;

interface Flying {
  m: Meteor;
  el: SVGSVGElement;
  spin: SVGElement[];
  dots: SVGCircleElement[];
}

/** One rock in a 120-unit box (viewBox −6…126 leaves room for the ring), drawn at `m.size` px. */
function rockMarkup(m: Meteor, icon: Icon, clipId: string): string {
  const { outline, craters } = rockShape(m.seed);
  const px = 120 / m.size; // units per screen pixel
  const s = 1.55; // 24-unit logo → ~37 units, about a third of the rock
  const logo = `<path d="${icon.path}" transform="translate(${60 - 12 * s} ${60 - 12 * s}) scale(${s})"/>`;
  const off = (0.9 * px).toFixed(2);
  const spin = 'data-spin transform="rotate(0 60 60)"';
  return `
    <defs><clipPath id="${clipId}"><path d="${outline}" ${spin}/></clipPath></defs>
    <g class="rock">
      <g clip-path="url(#${clipId})">
        <rect width="120" height="120" fill="url(#meteor-body)"/>
        <rect width="120" height="120" filter="url(#meteor-grain)" opacity="0.55" style="mix-blend-mode:overlay"/>
        <g ${spin}>${craters
          .map(
            (k) =>
              `<ellipse cx="${k.x.toFixed(1)}" cy="${k.y.toFixed(1)}" rx="${k.rx.toFixed(1)}" ry="${k.ry.toFixed(1)}" transform="rotate(${k.rot.toFixed(0)} ${k.x.toFixed(1)} ${k.y.toFixed(1)})" fill="url(#meteor-crater)"/>`,
          )
          .join('')}</g>
        <rect width="120" height="120" fill="url(#meteor-peach)"/>
        <rect width="120" height="120" fill="url(#meteor-night)"/>
      </g>
      <path d="${outline}" ${spin} fill="none" stroke="url(#meteor-edge)" stroke-width="${(1.2 * px).toFixed(2)}"/>
    </g>
    <g transform="translate(${off} ${off})" fill="#f5f1fa" opacity="0.22">${logo}</g>
    <g transform="translate(-${off} -${off})" fill="#06060a" opacity="0.85">${logo}</g>
    <g class="face" fill="#f5f1fa">${logo}</g>
    <circle class="ring" cx="60" cy="60" r="58" stroke-width="${(1.5 * px).toFixed(2)}"/>`;
}

export function initHeroMeteors(flight: HeroFlight): void {
  const { hero, desktop, reduced } = flight;
  const layer = hero.querySelector<HTMLElement>('[data-meteors]');
  const trails = layer?.querySelector<SVGSVGElement>('.meteor-trails');
  const card = hero.querySelector<HTMLElement>('[data-meteor-card]');
  const link = hero.querySelector<SVGSVGElement>('.meteor-link');
  const linkPath = link?.querySelector('path');
  if (!layer || !trails || !card || !link || !linkPath) return;

  const facts = JSON.parse(card.dataset.facts ?? '{}') as Facts;
  const ids = Object.keys(facts);
  if (ids.length === 0) return;
  const nextId = createDeck(ids, Math.random);
  const slot = <T extends Element>(name: string) => card.querySelector<T>(`[data-slot="${name}"]`)!;

  let icons: Record<string, Icon> | null = null;
  let sky: Sky | null = null;
  let flying: Flying[] = [];
  let frame = 0;
  let timer = 0;
  let last = 0;
  let passes = 0;
  let groupRemaining = 0;
  let count = 0;
  let lastLaunch = -Infinity;
  let inView = true;
  let hovered: Meteor | null = null;
  let selected: Flying | null = null;
  let returnFocus: HTMLElement | null = null;

  const active = () =>
    desktop.matches && !reduced.matches && inView && document.visibilityState === 'visible';

  const heroPoint = (clientX: number, clientY: number): Vec => {
    const r = hero.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };

  /** The sky as it is now: hero size, where the text ends, the planet and the rocket. */
  const measure = (): Sky | null => {
    const planet = hero.querySelector('.scene .planet');
    if (!planet) return null;
    const hr = hero.getBoundingClientRect();
    const pr = planet.getBoundingClientRect();
    const text = [
      ...hero.querySelectorAll('.path-label, h1 span, .identity, .tagline, .latest, .actions, .mission'),
    ]
      .filter((n) => (n as HTMLElement).offsetParent !== null)
      .map((n) => {
        if (n.matches('.actions, .mission')) return n.getBoundingClientRect().right;
        const range = document.createRange(); // the text itself, not its column-wide box
        range.selectNodeContents(n);
        return range.getBoundingClientRect().right;
      });
    const rocket = flight.position();
    return {
      width: hr.width,
      height: hr.height,
      textRight: Math.max(0, ...text) - hr.left,
      planet: {
        c: { x: pr.left + pr.width / 2 - hr.left, y: pr.top + pr.height / 2 - hr.top },
        R: pr.width / 2,
      },
      avoid: rocket ? [rocket] : [],
    };
  };

  const render = (f: Flying) => {
    const { m } = f;
    const half = m.size * 0.55; // the box's centre: (60 + 6) / 120 of the size
    f.el.style.transform = `translate(${(m.pos.x - half).toFixed(1)}px, ${(m.pos.y - half).toFixed(1)}px)`;
    const rot = `rotate(${m.angle.toFixed(1)} 60 60)`;
    for (const n of f.spin) n.setAttribute('transform', rot);
    const dots = trailDots(m, DOTS);
    f.dots.forEach((dot, i) => {
      const p = dots[i];
      dot.setAttribute('cx', p ? p.x.toFixed(1) : '-99');
      dot.setAttribute('cy', p ? p.y.toFixed(1) : '-99');
    });
  };

  const remove = (f: Flying) => {
    f.el.remove();
    f.dots.forEach((d) => d.remove());
    flying = flying.filter((x) => x !== f);
  };

  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    for (const f of [...flying]) {
      if (!selected && f.m !== hovered && sky) step(f.m, sky.planet, dt);
      if (sky && isGone(f.m, sky)) remove(f);
      else render(f);
    }
    frame = flying.length > 0 && !selected ? requestAnimationFrame(tick) : 0;
  };

  const run = () => {
    if (frame || flying.length === 0 || selected) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(launch, ms);
  };

  async function launch() {
    timer = 0;
    if (!active() || passes >= MAX_PASSES) return;
    if (selected || flying.length >= MAX_VISIBLE || performance.now() - lastLaunch < QUIET_AFTER_LAUNCH_MS) {
      schedule(RETRY_MS);
      return;
    }
    icons ??= (await import('../../data/tech-icons')).techIcons as Record<string, Icon>;
    if (!active()) return;
    sky = measure();
    const id = nextId();
    const icon = icons[id];
    const m = sky && icon ? spawn(id, sky, Math.random) : null;
    if (!m || !icon) {
      schedule(RETRY_MS);
      return;
    }
    const el = document.createElementNS(SVG_NS, 'svg');
    el.setAttribute('class', 'meteor');
    el.setAttribute('viewBox', '-6 -6 132 132');
    el.setAttribute('width', String(m.size * 1.1));
    el.setAttribute('height', String(m.size * 1.1));
    el.innerHTML = rockMarkup(m, icon, `meteor-clip-${++count}`);
    const dots = Array.from({ length: DOTS }, (_, i) => {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('class', 'trail-dot');
      dot.setAttribute('r', '0.875');
      dot.setAttribute('opacity', (0.42 * (1 - i / DOTS)).toFixed(2));
      trails!.append(dot);
      return dot;
    });
    const f: Flying = { m, el, spin: [...el.querySelectorAll<SVGElement>('[data-spin]')], dots };
    layer!.append(el);
    flying.push(f);
    render(f);
    passes++;
    if (groupRemaining === 0) {
      const roll = Math.random();
      groupRemaining = roll < 0.15 ? 2 : roll < 0.45 ? 1 : 0;
    } else {
      groupRemaining--;
    }
    run();
    schedule(groupRemaining ? GROUP_GAP_MS : GAP_MS[0] + Math.random() * (GAP_MS[1] - GAP_MS[0]));
  }

  const setHot = (f: Flying | undefined, hot: boolean) => f?.el.classList.toggle('is-hot', hot);

  // ---------- Card ----------
  const open = (f: Flying) => {
    const fact = facts[f.m.id];
    const icon = icons?.[f.m.id];
    if (!fact || !icon || !sky) return;
    selected = f;
    setHot(f, true);
    slot('slug').textContent = f.m.id;
    slot('name').textContent = icon.name;
    slot('what').textContent = fact.what;
    slot('when').textContent = fact.when;
    slot<HTMLAnchorElement>('more').href = fact.href;
    const logo = slot<SVGPathElement>('logo');
    logo.setAttribute('d', icon.path);
    logo.setAttribute('fill', icon.color);

    // Over the planet, below and right of the rock: the text side stays readable.
    card.hidden = false;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const { pos, size } = f.m;
    const x = Math.min(pos.x + size / 2 + 72, sky.width - w - 16);
    let y = Math.max(16, pos.y + size / 2 + 96);
    // Never over the rocket or its waypoint label: drop below them.
    const hr = hero.getBoundingClientRect();
    for (const el of hero.querySelectorAll<HTMLElement>('.flyer:not([hidden]), .waypoint:not([hidden])')) {
      const r = el.getBoundingClientRect();
      const [l, t, rr, b] = [r.left - hr.left, r.top - hr.top, r.right - hr.left, r.bottom - hr.top];
      if (r.width && l < x + w && rr > x && t < y + h && b > y) y = b + 12;
    }
    y = Math.min(y, sky.height - h - 16);
    card.style.translate = `${x}px ${y}px`;
    const from = { x: pos.x + size * 0.45, y: pos.y + size * 0.3 };
    const to = { x: x + 28, y };
    linkPath.setAttribute('d', `M${from.x} ${from.y} Q${to.x - 4} ${from.y + 12} ${to.x} ${to.y}`);
    link.classList.add('is-on');

    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    card.focus({ preventScroll: true });
  };

  const close = () => {
    if (!selected) return;
    const hadFocus = card.contains(document.activeElement);
    setHot(selected, selected.m === hovered);
    selected = null;
    card.hidden = true;
    link.classList.remove('is-on');
    if (hadFocus) {
      if (returnFocus && returnFocus !== document.body) returnFocus.focus({ preventScroll: true });
      else (document.activeElement as HTMLElement | null)?.blur();
    }
    run();
  };

  const clear = () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = 0;
    close();
    [...flying].forEach(remove);
    hovered = null;
    hero.removeAttribute('data-meteor-hot');
  };

  const wake = () => {
    if (active()) {
      if (!timer || flying.length === 0) schedule(FIRST_MS);
      run();
    } else {
      window.clearTimeout(timer);
      timer = 0;
    }
  };

  // ---------- Pointer ----------
  hero.addEventListener('pointermove', (event) => {
    if (!sky || flying.length === 0) return;
    const hit = hitTest(
      heroPoint(event.clientX, event.clientY),
      flying.map((f) => f.m),
      sky.planet,
    );
    const next = hit ?? null;
    if (next === hovered) return;
    if (hovered && hovered !== selected?.m)
      setHot(
        flying.find((f) => f.m === hovered),
        false,
      );
    hovered = next;
    setHot(
      flying.find((f) => f.m === hovered),
      true,
    );
    hero.toggleAttribute('data-meteor-hot', hovered !== null);
  });

  hero.addEventListener('pointerleave', () => {
    if (hovered && hovered !== selected?.m)
      setHot(
        flying.find((f) => f.m === hovered),
        false,
      );
    hovered = null;
    hero.removeAttribute('data-meteor-hot');
  });

  // Capture: runs before the rocket's click handler (flight.ts) and keeps it from launching.
  hero.addEventListener(
    'click',
    (event) => {
      if (card.contains(event.target as Node)) return;
      if (selected) {
        close();
        event.stopImmediatePropagation();
        return;
      }
      if (!sky) return;
      const hit = hitTest(
        heroPoint(event.clientX, event.clientY),
        flying.map((f) => f.m),
        sky.planet,
      );
      const f = hit && flying.find((x) => x.m === hit);
      if (!f) return;
      event.stopImmediatePropagation();
      open(f);
    },
    { capture: true },
  );

  // A click that reached the rocket launched it: leave its flight alone for a moment.
  hero.addEventListener('click', () => {
    lastLaunch = performance.now();
  });

  card.addEventListener('click', (event) => {
    event.stopPropagation(); // the card is not sky: no launch
    if ((event.target as Element).closest('[data-meteor-close]')) close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && selected) close();
  });

  // ---------- When to fly ----------
  new IntersectionObserver(([entry]) => {
    inView = entry?.isIntersecting ?? true;
    if (inView) {
      passes = 0;
      groupRemaining = 0;
    }
    wake();
  }).observe(hero);

  document.addEventListener('visibilitychange', wake);
  const onMedia = () => {
    if (!active()) clear();
    wake();
  };
  desktop.addEventListener('change', onMedia);
  reduced.addEventListener('change', onMedia);

  // Hero coordinates change with the size: start over without animation.
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      clear();
      wake();
    }, 150);
  });
}
