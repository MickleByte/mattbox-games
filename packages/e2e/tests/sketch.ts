import type { Page } from '@playwright/test';
import { expect } from './room';

export const pad = (phone: Page) => phone.getByRole('img', { name: 'Your drawing' });
/** Every line in a drawing is one of these. */
export const lines = (sketch: ReturnType<typeof pad>) => sketch.locator('path');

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
