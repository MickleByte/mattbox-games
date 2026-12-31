import type { Page } from '@playwright/test';
import { expect } from './room';

export const pad = (phone: Page) => phone.getByRole('img', { name: 'Your drawing' });
/** Every line in a drawing is one of these. */
/** Not the ones in its mask, which only uncover it. */
export const lines = (sketch: ReturnType<typeof pad>) => sketch.locator('g path');

/** Draws a line across the pad, at a height of its own so that drawings can be told apart. */
export async function drawLine(phone: Page, height = 0.5) {
  const box = await pad(phone).boundingBox();
  if (!box) throw new Error('No pad');
  const y = box.y + box.height * height;
  await phone.mouse.move(box.x + box.width * 0.2, y);
  await phone.mouse.down();
  await phone.mouse.move(box.x + box.width * 0.8, y, { steps: 5 });
  await phone.mouse.up();
}

export async function sendDrawing(phone: Page, height?: number) {
  await drawLine(phone, height);
  await phone.getByRole('button', { name: 'Send it' }).click();
}

export async function sendLine(phone: Page, text: string) {
  await phone.getByLabel('What’s going on here?').fill(text);
  await phone.getByRole('button', { name: 'Send it' }).click();
}

/** Starts Sketchy Lines from the lobby. */
export async function startSketch(tv: Page) {
  await tv.getByRole('button', { name: 'Change game' }).click();
  await tv.getByRole('button', { name: 'Play this one' }).click();
  await expect(tv.getByText('Sketchy Lines')).toBeVisible();
  await tv.getByRole('button', { name: 'Start the show' }).click();
}

/** Plays every turn of a three-player game, up to the first reveal. */
export async function playTurns(phones: Page[]) {
  await Promise.all(phones.map((phone, i) => sendDrawing(phone, 0.2 + i * 0.1)));
  await Promise.all(phones.map((phone, i) => sendLine(phone, `Written by ${i}`)));
  await Promise.all(phones.map((phone, i) => sendDrawing(phone, 0.6 + i * 0.1)));
}

/** The phone of the player whose chain is on the TV. Every other phone must say to watch it. */
export async function starterAmong(phones: Page[]): Promise<Page> {
  const isAt = (phone: Page, name: string) => phone.getByRole('heading', { name }).isVisible();
  let starters: Page[] = [];
  // The TV can move on to a chain before the phones do.
  await expect(async () => {
    const isStarter = await Promise.all(
      phones.map((phone) => isAt(phone, 'Your chain, your show')),
    );
    const isWatching = await Promise.all(phones.map((phone) => isAt(phone, 'Eyes on')));
    starters = phones.filter((_, i) => isStarter[i]);
    expect(starters).toHaveLength(1);
    expect(isWatching.filter(Boolean)).toHaveLength(phones.length - 1);
  }).toPass({ timeout: 12_000 });
  return starters[0] as Page;
}
