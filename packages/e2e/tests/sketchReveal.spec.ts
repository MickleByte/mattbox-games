import { expect, test } from './room';
import { lines, playTurns, starterAmong, startSketch } from './sketch';

const NAMES = ['Jo', 'Dan', 'Priya'];

test('the starter taps through a chain and the TV follows', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(NAMES, { query: '?try=sketch' });
  await startSketch(tv);
  await playTurns(phones);

  const starter = await starterAmong(phones);
  const name = NAMES[phones.indexOf(starter)] ?? '';
  await expect(tv.getByRole('heading', { name: `${name}’s chain` })).toBeVisible();
  await expect(tv.getByText('1 of 3', { exact: true })).toBeVisible();
  const spaces = tv.getByRole('list', { name: 'The chain so far' }).getByRole('listitem');
  // The prompt, and the first sketch.
  await expect(spaces).toHaveCount(4);
  await expect(tv.getByText('?', { exact: true })).toHaveCount(2);
  await expect(lines(spaces.nth(1).getByRole('img'))).toHaveCount(1);
  // Nobody else's name, and no characters.
  for (const other of NAMES.filter((each) => each !== name)) {
    await expect(tv.getByText(other, { exact: true })).toHaveCount(0);
  }
  await expect(tv.locator('.art')).toHaveCount(0);

  await starter.getByRole('button', { name: 'Show the next one' }).click();
  await expect(tv.getByText('?', { exact: true })).toHaveCount(1);
  await expect(spaces.nth(2)).toHaveText(/^Written by \d$/);
  // The phone keeps up, and what was there before stays.
  await expect(starter.getByText(/^Written by \d$/)).toBeVisible();
  await expect(lines(spaces.nth(1).getByRole('img'))).toHaveCount(1);
  await starter.getByRole('button', { name: 'Show the next one' }).click();
  await expect(tv.getByText('?', { exact: true })).toHaveCount(0);
  await expect(lines(spaces.nth(3).getByRole('img'))).toHaveCount(1);
  await expect(starter.getByRole('button', { name: 'Finish the chain' })).toBeVisible();
});

test('the reveal moves on by itself when the starter has gone', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(NAMES, { query: '?try=sketch&link=3' });
  await startSketch(tv);
  await playTurns(phones);
  const starter = await starterAmong(phones);
  await starter.close();
  await expect(tv.getByText('?', { exact: true })).toHaveCount(1);
  await expect(tv.getByText('?', { exact: true })).toHaveCount(0);
});
