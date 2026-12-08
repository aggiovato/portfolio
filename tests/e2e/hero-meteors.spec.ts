import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Technology meteorites behind Jupiter (HeroMeteors.astro). Playwright's clock drives the timers and
 * animation frames, so a pass that takes seconds on the page runs instantly here.
 */
const meteors = (page: Page) => page.locator('[data-meteors] .meteor');
const card = (page: Page) => page.getByRole('dialog');

/**
 * Advances the page clock until a meteorite is in the open sky (inside the hero, clear of the
 * planet) and returns its centre.
 */
async function nextMeteor(page: Page) {
  const planet = await page.locator('.scene .planet').boundingBox();
  const hero = await page.locator('[data-launchpad]').boundingBox();
  if (!planet || !hero) throw new Error('hero not rendered');
  for (let i = 0; i < 80; i++) {
    await page.clock.runFor(500);
    const box = await meteors(page).first().boundingBox();
    if (!box) continue;
    const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const r = planet.width / 2;
    const inSky = c.y > hero.y + box.height;
    if (inSky && Math.hypot(c.x - (planet.x + r), c.y - (planet.y + r)) > r + box.width) return c;
  }
  throw new Error('no meteorite crossed the sky');
}

test.describe('hero meteorites', () => {
  test.skip(({ isMobile }) => isMobile, 'Desktop-only enhancement');

  test.beforeEach(async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
  });

  test('a click on a meteorite opens its card instead of launching the rocket', async ({ page }) => {
    const hero = page.locator('[data-launchpad]');
    const c = await nextMeteor(page);
    await page.mouse.click(c.x, c.y);

    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole('heading', { level: 2 })).not.toBeEmpty();
    await expect(card(page).getByRole('link', { name: 'More in About' })).toHaveAttribute(
      'href',
      /^\/about\/#skill-[a-z]+$/,
    );
    await expect(hero.locator('.waypoint-note')).toHaveText('// arrival point');

    // A click elsewhere only closes the card: the rocket stays where it landed.
    const box = await hero.boundingBox();
    if (!box) throw new Error('hero not rendered');
    await page.mouse.click(box.x + box.width * 0.5, box.y + 60);
    await expect(card(page)).toBeHidden();
    await expect(hero.locator('.waypoint-note')).toHaveText('// arrival point');
  });

  test('Escape and the close button close the card', async ({ page }) => {
    let c = await nextMeteor(page);
    await page.mouse.click(c.x, c.y);
    await expect(card(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();

    c = await nextMeteor(page);
    await page.mouse.click(c.x, c.y);
    await card(page).getByRole('button', { name: 'Close' }).click();
    await expect(card(page)).toBeHidden();
  });

  test('the open card has no WCAG A/AA violations', async ({ page }) => {
    const c = await nextMeteor(page);
    await page.mouse.click(c.x, c.y);
    await expect(card(page)).toBeVisible();
    const results = await new AxeBuilder({ page })
      .include('[data-meteor-card]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test('the Spanish card links to its technology on «Sobre mí»', async ({ page }) => {
    await page.goto('/es/');
    const c = await nextMeteor(page);
    await page.mouse.click(c.x, c.y);
    await expect(card(page).getByRole('link', { name: 'Más en Sobre mí' })).toHaveAttribute(
      'href',
      /^\/es\/about\/#skill-[a-z]+$/,
    );
  });

  test('none fly with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await page.clock.runFor(30_000);
    await expect(meteors(page)).toHaveCount(0);
  });
});

test('none fly on phones', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Phone project only');
  await page.clock.install();
  await page.goto('/');
  await page.clock.runFor(30_000);
  await expect(meteors(page)).toHaveCount(0);
});
