import type { Locator, Page } from '@playwright/test';
import { comeBack, expect, test } from '../tests/room';
import { drawLine, lines, pad, starterAmong, startSketch } from '../tests/sketch';

const NAMES = ['Jo', 'Dan', 'Priya', 'Theo', 'Maximilian W', 'Ash', 'Lou', 'Sam'];
/** Who does what, by position in NAMES. Everyone else behaves. */
const REFRESHES = 1;
const CLOSES_TAB = 2;
const DOUBLE_TAPS = 3;
const NEVER_DRAWS = 4;
const NEVER_SENDS = 5;
const REMOVED = 6;

const byName = (i: number) => NAMES[i] ?? '';
const everyone = NAMES.map((_, i) => i);
const send = (phone: Page) => phone.getByRole('button', { name: 'Send it' });

test('eight players of Sketchy Lines, with refreshes, a closed tab, someone who never draws and someone removed', async ({
  openRoom,
}) => {
  test.setTimeout(540_000);
  const { tv, phones, code } = await openRoom(NAMES, {
    // The clocks for the reveal and the pick are the real ones, so a slow phone has as long as ever.
    query: '?try=sketch&sketch=20&caption=30&reveal=20',
  });
  const phone = (i: number): Page => {
    const page = phones[i];
    if (!page) throw new Error(`No phone ${i}`);
    return page;
  };
  const menu = tv.getByRole('dialog', { name: 'Host menu' });
  /** Everything that should turn up in a chain, as "who: what". */
  const sent: string[] = [];

  /** Each player draws as many lines as their place in the list, so a sketch says whose it is. */
  async function draw(i: number, from = 0) {
    await expect(pad(phone(i))).toBeVisible({ timeout: 40_000 });
    for (let line = from; line <= i; line++) await drawLine(phone(i), 0.1 + line * 0.1);
    await expect(lines(pad(phone(i)))).toHaveCount(i + 1);
    sent.push(`${byName(i)}: ${i + 1}`);
  }

  async function sketchTurn(turn: number, players: number[]) {
    await expect(tv.getByText(`${turn} of 5`, { exact: true })).toBeVisible({ timeout: 40_000 });
    await Promise.all(
      players.map(async (i) => {
        if (i === NEVER_DRAWS) return;
        if (turn === 1 && (i === REFRESHES || i === CLOSES_TAB)) {
          await drawLine(phone(i), 0.1);
          if (i === REFRESHES) await phone(i).reload();
          else {
            const old = phone(i);
            await old.close();
            phones[i] = await comeBack(old, code, byName(i));
          }
          // A refresh keeps the drawing. Closing the tab means a clean sheet.
          const kept = i === REFRESHES ? 1 : 0;
          await expect(lines(pad(phone(i)))).toHaveCount(kept);
          await draw(i, kept);
        } else await draw(i);
        // Left on the pad, it should go in by itself when the clock stops.
        if (i === NEVER_SENDS) return;
        if (i === DOUBLE_TAPS) await send(phone(i)).dblclick();
        else await send(phone(i)).click();
      }),
    );
  }

  async function lineTurn(turn: number, players: number[]) {
    await expect(tv.getByText(`${turn} of 5`, { exact: true })).toBeVisible({ timeout: 40_000 });
    await Promise.all(
      players.map(async (i) => {
        const box = phone(i).getByLabel('What’s going on here?');
        const sitsOut = phone(i).getByRole('heading', { name: 'Sit this one out' });
        await expect(box.or(sitsOut)).toBeVisible();
        if (await sitsOut.isVisible()) return;
        const text = `${byName(i)} says ${turn}`;
        await box.fill(text);
        sent.push(`${byName(i)}: ${text}`);
        if (i === DOUBLE_TAPS) await send(phone(i)).dblclick();
        else await send(phone(i)).click();
      }),
    );
  }

  await startSketch(tv);
  await sketchTurn(1, everyone);

  // The host removes someone who has something to describe, or who has nothing and is sitting out.
  const staying = everyone.filter((i) => i !== REMOVED);
  await lineTurn(2, staying);
  await tv.getByRole('button', { name: 'Host menu' }).click();
  for (const _ of ['ask', 'confirm']) {
    await menu.getByRole('button', { name: `Remove ${byName(REMOVED)}` }).click();
  }
  await expect(phone(REMOVED).getByText('taken you out of this show')).toBeVisible();

  await sketchTurn(3, staying);
  await lineTurn(4, staying);
  await tv.reload();
  await sketchTurn(5, staying);

  // ---------- The reveal
  const scores = new Map(staying.map((i) => [byName(i), 0]));
  const starters: string[] = [];
  const shown: string[] = [];
  const spaces = tv.getByRole('list', { name: 'The chain so far' }).getByRole('listitem');
  const empty = tv.getByText('?', { exact: true });

  /** Reads the finished board. Every part must be by whoever the TV says made it. */
  async function readBoard(): Promise<string[]> {
    const credits = tv.locator('.board-credit');
    await expect(credits.first()).toBeVisible();
    const authors = (await credits.allInnerTexts()).map((text) => text.trim());
    await expect(spaces).toHaveCount(authors.length + 1);
    await expect(spaces.filter({ hasText: 'Loading…' })).toHaveCount(0, { timeout: 15_000 });
    return Promise.all(
      authors.map(async (author, i) => {
        const space = spaces.nth(i + 1);
        const text = (await space.innerText()).trim();
        if (text) expect(text.startsWith(`${author} says `), `${author}: ${text}`).toBe(true);
        else await expect(lines(space.getByRole('img'))).toHaveCount(NAMES.indexOf(author) + 1);
        return `${author}: ${text || NAMES.indexOf(author) + 1}`;
      }),
    );
  }

  /** What one of the buttons to pick from has on it, and who that must be by. */
  async function readPick(pick: Locator): Promise<string> {
    const sketch = pick.getByRole('img', { name: 'Sketch', exact: true });
    // As long as there is to pick.
    await expect(sketch.or(pick.locator('.picks-line'))).toBeVisible({ timeout: 20_000 });
    if (await sketch.isVisible()) {
      const count = await lines(sketch).count();
      return `${byName(count - 1)}: ${count}`;
    }
    const text = (await pick.locator('.picks-line').innerText()).trim();
    return `${text.split(' says ')[0]}: ${text}`;
  }

  // The last turn runs its full time first, because someone never draws.
  for (let chain = 1; chain <= NAMES.length; chain++) {
    await expect(tv.getByText(`${chain} of 8`, { exact: true })).toBeVisible({ timeout: 40_000 });
    const title = tv.getByRole('heading', { name: /’s chain$/ });
    const starter = (await title.innerText()).trim().replace(/’s chain$/, '');
    starters.push(starter);
    const i = NAMES.indexOf(starter);
    if (chain === 2) {
      await tv.reload();
      await expect(title).toBeVisible();
    }

    if (i === REMOVED) {
      // Nobody to tap, and nobody to pick. The chain runs by itself and still says who made what.
      await expect(tv.getByRole('heading', { name: 'No favourite this time' })).toBeVisible({
        timeout: 100_000,
      });
      shown.push(...(await readBoard()));
      continue;
    }

    expect(await starterAmong(staying.map(phone))).toBe(phone(i));
    const next = phone(i).getByRole('button', { name: 'Show the next one' });
    const finish = phone(i).getByRole('button', { name: 'Finish the chain' });
    const total = (await spaces.count()) - 1;
    /** The TV can hear of a step first. A tap meant for the step before it would not count. */
    const phoneIsAt = (step: number) =>
      expect(phone(i).getByText(`${step} of ${total}`, { exact: true })).toBeVisible();
    for (let left = await empty.count(); left > 0; left--) {
      await phoneIsAt(total - left);
      // The second tap of two must not skip a step.
      if (i === DOUBLE_TAPS) await next.dblclick();
      else await next.click();
      await expect(empty).toHaveCount(left - 1);
    }
    await phoneIsAt(total);
    await finish.click();
    const picks = phone(i).locator('.picks button');
    await expect(picks.first()).toBeVisible();
    if (i === REFRESHES) {
      await phone(i).reload();
      await expect(picks.first()).toBeVisible();
    }
    const offered = await Promise.all((await picks.all()).map(readPick));
    if (i === NEVER_DRAWS) {
      await expect(tv.getByRole('heading', { name: 'No favourite this time' })).toBeVisible({
        timeout: 40_000,
      });
    } else {
      if (i === DOUBLE_TAPS) await picks.last().dblclick();
      else await picks.last().click();
      await expect(tv.getByRole('heading', { name: / gets the points!$/ })).toBeVisible();
    }
    const parts = await readBoard();
    shown.push(...parts);
    // In order, everything that somebody else made, and nothing of their own.
    expect(offered).toEqual(parts.filter((part) => !part.startsWith(`${starter}: `)));
    if (i !== NEVER_DRAWS) {
      const winner = offered.at(-1)?.split(':')[0] ?? '';
      await expect(tv.locator('.board-credit-winner')).toHaveText(winner);
      if (scores.has(winner)) scores.set(winner, (scores.get(winner) ?? 0) + 1000);
    }
    // There is time for a slow drawing to get to the board, so nobody waits for the rest of it.
    await tv.getByRole('button', { name: 'Host menu' }).click();
    await menu.getByRole('button', { name: 'Skip ahead' }).click();
  }

  expect(starters.sort()).toEqual([...NAMES].sort());
  // Nothing lost, nothing twice, and nothing from someone who sent nothing.
  expect(shown.sort()).toEqual(sent.sort());

  await expect(tv.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 40_000 });
  for (const i of staying) {
    const score = (scores.get(byName(i)) ?? 0).toLocaleString('en-GB');
    await expect(phone(i).getByText(score, { exact: true })).toBeVisible();
  }
  await tv.getByRole('button', { name: 'Play again' }).click();
  await expect(tv.getByText('7 of 8')).toBeVisible();
});
