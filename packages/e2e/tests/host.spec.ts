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
