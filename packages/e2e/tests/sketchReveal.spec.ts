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
  test.setTimeout(60_000);
  const { tv, phones } = await openRoom(NAMES, { query: '?try=sketch&link=3' });
  await startSketch(tv);
  await playTurns(phones);
  const starter = await starterAmong(phones);
  await starter.close();
  await expect(tv.getByText('?', { exact: true })).toHaveCount(1);
  await expect(tv.getByText('?', { exact: true })).toHaveCount(0);
});

test('a complete game, from the lobby to the winner and back', async ({ openRoom }) => {
  test.setTimeout(90_000);
  const { tv, phones } = await openRoom(NAMES, { query: '?try=sketch&reveal=4' });
  await startSketch(tv);
  await playTurns(phones);

  const scores = new Map(NAMES.map((name) => [name, 0]));
  const credits = tv.locator('.board-credit');
  for (const chain of [1, 2, 3]) {
    await expect(tv.getByText(`${chain} of 3`, { exact: true })).toBeVisible();
    const starter = await starterAmong(phones);
    const name = NAMES[phones.indexOf(starter)] ?? '';
    await starter.getByRole('button', { name: 'Show the next one' }).click();
    await starter.getByRole('button', { name: 'Show the next one' }).click();
    await starter.getByRole('button', { name: 'Finish the chain' }).click();

    await expect(
      tv.getByRole('heading', { name: `${name}, which one’s your favourite?` }),
    ).toBeVisible();
    await expect(credits).toHaveText([`${name}’s own`]);
    // The line is number 1, and the sketch after it is number 2, on the TV and on the phone.
    const line = starter.getByRole('button', { name: /^1 ?Written by \d$/ });
    await expect(line).toBeVisible();
    await expect(starter.getByText(/It started as/)).toBeVisible();
    const author = NAMES[Number((await line.innerText()).at(-1))] ?? '';
    const other = NAMES.find((each) => each !== name && each !== author) ?? '';
    // Someone gets two favourites if they can, so that the scores are not all the same.
    const picked = chain === 1 ? author : other;
    await (chain === 1 ? line : starter.getByRole('button', { name: /^2/ })).click();

    await expect(tv.getByRole('heading', { name: `${picked} gets the points!` })).toBeVisible();
    await expect(credits).toHaveText([name, author, other]);
    await expect(tv.locator('.board-credit-winner')).toHaveText(picked);
    const lucky = phones[NAMES.indexOf(picked)] as typeof tv;
    await expect(lucky.getByRole('heading', { name: `${name} picked yours!` })).toBeVisible();
    scores.set(picked, (scores.get(picked) ?? 0) + 1000);
  }

  await expect(tv.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 20_000 });
  for (const [i, phone] of phones.entries()) {
    const score = (scores.get(NAMES[i] ?? '') ?? 0).toLocaleString('en-GB');
    await expect(phone.getByText(score, { exact: true })).toBeVisible();
  }
  await tv.getByRole('button', { name: 'Play again' }).click();
  await expect(tv.getByText('Sketchy Lines')).toBeVisible();
  await expect(tv.getByRole('button', { name: 'Start the show' })).toBeEnabled();
});
