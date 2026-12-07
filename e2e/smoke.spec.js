import { test, expect } from '@playwright/test';

// Plays the first minute of a new player's visit and fails on any error in the console.
test('start, set sail, read the clues', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push(`console error: ${msg.text()}`);
  });

  await page.goto('/?seed=4242&v=3');

  // The start screen, for island #4242.
  await expect(page.locator('#loading')).toHaveCount(0);
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#start-island')).toContainText('Island #4242 · ');

  // Set sail: the HUD shows the hunt, moored at the jetty.
  await page.locator('#start-go').click();
  await expect(page.locator('#start')).toBeHidden();
  await expect(page.locator('#treasure-text')).toHaveText(/Treasure 0 \/ \d+/);
  await expect(page.locator('#sail-text')).toContainText('Moored');

  // Hold W: the boat casts off and gets moving.
  await page.keyboard.down('KeyW');
  await expect(page.locator('#sail-text')).toHaveText(/\d+\.\d kn/, { timeout: 30_000 });
  await page.keyboard.up('KeyW');
  await expect(page.locator('#timer-text')).toHaveText(/⏱ \d+:\d\d/);

  // M opens the large map and the clue list, one clue per treasure.
  await page.keyboard.press('KeyM');
  await expect(page.locator('#minimap')).toHaveClass(/large/);
  await expect(page.locator('#clues')).toBeVisible();
  const total = Number((await page.locator('#treasure-text').textContent()).match(/\/ (\d+)/)[1]);
  await expect(page.locator('#clue-list li')).toHaveCount(total);
  await expect(page.locator('#clue-list li').first()).toContainText(/about \d+ m [a-z-]+ of the /);

  // The captain's trail starts with a message in a bottle.
  await expect(page.locator('#trail-clues')).toBeVisible();
  await expect(page.locator('#trail-clue')).toContainText('message in a bottle');

  // A hint costs 30 seconds and marks the search area.
  await page.locator('#clue-list button').first().click();
  await expect(page.locator('#clue-list .clue-hinted')).toHaveCount(1);

  // The spyglass goes up and down with Z, with a photo button while it's up.
  await page.keyboard.press('KeyM');
  await page.keyboard.press('KeyZ');
  await expect(page.locator('#photo-btn')).toBeVisible();
  await page.keyboard.press('KeyZ');
  await expect(page.locator('#photo-btn')).toBeHidden();
  await page.keyboard.press('KeyM');

  // Esc opens the pause menu.
  await page.keyboard.press('KeyM');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeVisible();

  // The journal has a fish tab and a wildlife tab.
  await page.locator('#open-journal').click();
  await page.locator('#journal-tab-wildlife').click();
  await expect(page.locator('#journal-summary')).toContainText('of 7 animals seen');
  await expect(page.locator('#journal-list li')).toHaveCount(7);
  await page.locator('#journal-tab-fish').click();
  await expect(page.locator('#journal-summary')).toContainText('species caught');

  expect(problems).toEqual([]);
});
