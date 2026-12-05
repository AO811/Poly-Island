import { test, expect } from '@playwright/test';

test.describe('on a phone held upright', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('offers to rotate, plays in portrait, and fits the clues', async ({ page }) => {
    const problems = [];
    page.on('pageerror', (err) => problems.push(err.message));

    await page.goto('/?seed=4242');
    await expect(page.locator('#start .touch-only')).toBeVisible();
    await page.locator('#start-go').tap();

    // Browsers here can't force landscape, so the rotate screen offers to carry on.
    await expect(page.locator('#orientation-gate')).toBeVisible();
    await page.locator('#orientation-continue').tap();
    await expect(page.locator('#orientation-gate')).toBeHidden();
    await expect(page.locator('#hud')).toBeVisible();

    // Tap the map: the clues sit below it, inside the screen.
    await page.locator('#minimap').tap();
    const clues = page.locator('#clues');
    await expect(clues).toBeVisible();
    const box = await clues.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    expect(box.x).toBeGreaterThanOrEqual(0);

    expect(problems).toEqual([]);
  });
});

test('explains itself when the browser has no WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return /webgl/.test(type) ? null : original.call(this, type, ...rest);
    };
  });
  await page.goto('/');
  await expect(page.locator('.startup-error')).toBeVisible();
  await expect(page.locator('.startup-error')).toContainText('WebGL');
});
