import type { Page } from '@playwright/test';
import { expect, test } from './room';

const openMenu = async (tv: Page) => {
  await tv.getByRole('button', { name: 'Host menu' }).click();
  return tv.getByRole('dialog', { name: 'Host menu' });
};

test('the host removes a player, skips ahead and ends the show', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
  const theo = phones[3];
  if (!theo) throw new Error('No Theo');
  await tv.getByRole('button', { name: 'Start the show' }).click();
  await expect(tv.getByText('0 of 4')).toBeVisible();

  const menu = await openMenu(tv);
  await menu.getByRole('button', { name: 'Remove Theo' }).click();
  await menu.getByRole('button', { name: 'Never mind' }).click();
  await menu.getByRole('button', { name: 'Remove Theo' }).click();
  await expect(menu.getByText('can’t come back until the next show')).toBeVisible();
  await menu.getByRole('button', { name: 'Remove Theo' }).click();
  await expect(menu).toBeHidden();
  await expect(tv.getByText('0 of 3')).toBeVisible();
  await expect(theo.getByText('taken you out of this show')).toBeVisible();
  await expect(theo.getByLabel('Your name')).toBeVisible();

  await (await openMenu(tv)).getByRole('button', { name: 'Skip ahead' }).click();
  await expect(tv.getByRole('heading', { name: 'Scores after round 1' })).toBeVisible();

  await (await openMenu(tv)).getByRole('button', { name: 'End the show' }).click();
  await menu.getByRole('button', { name: 'End the show' }).click();
  await expect(tv.getByRole('heading', { name: 'share the night' })).toBeVisible();
  await tv.getByRole('button', { name: 'Play again' }).click();
  await expect(tv.getByText('3 of 8')).toBeVisible();
});

/** Counts the notes that a page plays. */
async function listen(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const { start } = OscillatorNode.prototype;
    OscillatorNode.prototype.start = function (...args) {
      if (this.context.state === 'running')
        document.documentElement.dataset.notes = `${document.documentElement.dataset.notes ?? ''}♪`;
      start.apply(this, args);
    };
  });
  return () => page.evaluate(() => document.documentElement.dataset.notes?.length ?? 0);
}

test('hosting turns the sound on, and the volume is remembered', async ({ page, openRoom }) => {
  const notes = await listen(page);
  const { tv } = await openRoom(['Jo']);
  await expect.poll(notes).toBeGreaterThan(0);
  await expect(tv.getByRole('button', { name: 'Turn sound on' })).toBeHidden();

  let menu = await openMenu(tv);
  await menu.getByLabel('Volume').fill('0.3');
  await menu.getByRole('button', { name: 'Mute' }).click();
  await tv.reload();
  menu = await openMenu(tv);
  await expect(menu.getByLabel('Volume')).toHaveValue('0.3');
  await expect(menu.getByRole('button', { name: 'Unmute' })).toBeVisible();
});

test('coming back to a show in a new tab turns the sound on', async ({ openRoom }) => {
  const { tv, code } = await openRoom(['Jo']);
  const again = await tv.context().newPage();
  const notes = await listen(again);
  await again.goto('/');
  await again.getByRole('button', { name: `Back to show ${code}` }).click();
  await expect(again.getByText('1 of 8')).toBeVisible();
  await expect.poll(notes).toBeGreaterThan(0);

  // Taking the show back has to turn it on in the first tab too, even after a refresh.
  const notesInFirst = await listen(tv);
  await tv.reload();
  await expect(again.getByRole('button', { name: 'Play here instead' })).toBeVisible();
  await again.getByRole('button', { name: 'Play here instead' }).click();
  await tv.getByRole('button', { name: 'Play here instead' }).click();
  await expect.poll(notesInFirst).toBeGreaterThan(0);
});

test('the game plays on when the browser has no sound', async ({ page, openRoom }) => {
  await page.addInitScript(() => Object.assign(window, { AudioContext: undefined }));
  const { tv } = await openRoom(['Jo', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  await expect(tv.getByRole('heading', { name: 'Write your answers' })).toBeVisible();
});

test('no phone shows a result before a TV on a slow network does', async ({ page, openRoom }) => {
  let delayMs = 0;
  await page.routeWebSocket(/.*/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((data) => setTimeout(() => socket.send(data), delayMs));
  });
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  const menu = await openMenu(tv);
  delayMs = 2500;
  await menu.getByRole('button', { name: 'End the show' }).click();
  await menu.getByRole('button', { name: 'End the show' }).click();
  const [jo] = phones;
  if (!jo) throw new Error('No phone');
  await expect(jo.getByRole('heading', { name: 'Drum roll' })).toBeVisible();
  await expect(jo.getByText('Stay put')).toBeVisible({ timeout: 15_000 });
  await expect(tv.getByRole('heading', { name: 'share the night' })).toBeVisible({ timeout: 1 });
});
