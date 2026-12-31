import { expect, test } from './room';

test('the host picks the new game, then changes back and starts Bagheads', async ({ openRoom }) => {
  const { tv, phones, code } = await openRoom(['Jo', 'Dan', 'Priya'], { query: '?try=sketch' });
  await tv.getByRole('button', { name: 'Change game' }).click();
  await tv.getByRole('button', { name: 'Play this one' }).click();
  await expect(tv.getByText('Sketchy Lines')).toBeVisible();
  for (const phone of phones) await expect(phone.getByText('Sketchy Lines')).toBeVisible();

  // Nobody has to join again.
  await expect(tv.getByTestId('room-code')).toHaveText(code);
  const players = tv.getByRole('list', { name: 'Players' }).getByRole('listitem');
  await expect(players).toHaveText(['Jo', 'Dan', 'Priya']);

  await tv.getByRole('button', { name: 'Change game' }).click();
  await tv.getByRole('button', { name: 'Play this one' }).click();
  await expect(tv.getByText('Bagheads')).toBeVisible();
  for (const phone of phones) await expect(phone.getByText('Sketchy Lines')).toBeHidden();
  await tv.getByRole('button', { name: 'Start the show' }).click();
  for (const phone of phones) await expect(phone.getByLabel('Your answer')).toBeVisible();
});
