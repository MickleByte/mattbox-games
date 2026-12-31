import type { Page } from '@playwright/test';
import { expect, test } from '../tests/room';

const NAMES = ['Jo', 'Dan', 'Priya', 'Theo', 'Maximilian W', 'Ash', 'Lou', 'Sam'];
/** Who does what, by position in NAMES. Everyone else behaves. */
const REFRESHES = 1;
const CLOSES_TAB = 2;
const DOUBLE_TAPS = 3;
const NEVER_SENDS = 4;
const LAST_SECOND = 5;
const WANDERS_OFF = 6;

const byName = (i: number) => NAMES[i] ?? '';

async function type(phone: Page, nth: number, text: string) {
  await expect(phone.getByText(`${nth} of 2`, { exact: true })).toBeVisible();
  await phone.getByLabel('Your answer').fill(text);
}

const send = (phone: Page) => phone.getByRole('button', { name: 'Send it' }).click();

/** Opens the game again in the same browser, like someone who closed the tab by mistake. */
async function comeBack(old: Page, code: string, name: string): Promise<Page> {
  const phone = await old.context().newPage();
  await phone.goto(`/?room=${code}`);
  await phone.getByRole('button', { name: `Rejoin ${code} as ${name}` }).click();
  return phone;
}

const wordsOn = async (tv: Page) => (await tv.locator('.answer-text').allInnerTexts()).map(tidy);
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

test('eight players, with refreshes, closed tabs, double taps and last-second answers', async ({
  openRoom,
}) => {
  test.setTimeout(420_000);
  const { tv, phones, code } = await openRoom(NAMES, {
    query: '?answer=20&vote=12&reveal=4&scoreboard=4',
  });
  const phone = (i: number): Page => {
    const page = phones[i];
    if (!page) throw new Error(`No phone ${i}`);
    return page;
  };
  const scores = new Map(NAMES.map((name) => [name, 0]));

  const award = (result: string, expected: number): string => {
    const [, name = '', points = ''] = tidy(result).match(/^(.+) \+([\d,]+)$/) ?? [];
    expect(NAMES).toContain(name);
    expect(Number(points.replace(',', '')), result).toBe(expected);
    scores.set(name, (scores.get(name) ?? 0) + expected);
    return name;
  };

  /** Watches a whole round of matchups on the TV, and returns every answer that was shown. */
  async function playRound(round: number, voters: number[], matchups: number): Promise<string[]> {
    const shown: string[] = [];
    for (let number = 1; number <= matchups; number++) {
      await expect(tv.getByText(`${number} of ${matchups}`, { exact: true })).toBeVisible({
        timeout: 25_000,
      });
      shown.push(...(await wordsOn(tv)));
      const pills = tv.getByTestId('points');
      // Double taps throughout. Only the first may count.
      const votes = voters.map(async (i) => {
        const choice = phone(i)
          .locator('.choices button')
          .nth(i % 2);
        await choice.dblclick({ timeout: 2500 }).catch(() => {});
      });
      await Promise.all([...votes, expect(pills).toHaveCount(2, { timeout: 20_000 })]);
      const results = await pills.allInnerTexts();
      const authors = results.map((result) => tidy(result).replace(/ \+[\d,]+$/, ''));
      const isContest = !shown.slice(-2).includes('No answer');
      // Worked out from who tapped what, so a vote that counts twice or not at all shows up here.
      const cast = voters.filter((i) => !authors.includes(byName(i))).map((i) => i % 2);
      results.forEach((result, side) => {
        const won = cast.filter((choice) => choice === side).length;
        const sweep = won === cast.length ? 250 : 0;
        const contest = Math.round((won / cast.length) * 1000) + sweep;
        const walkover = shown.at(side - 2) === 'No answer' ? 0 : 1000;
        award(result, (isContest ? contest : walkover) * round);
      });
      // Everyone but the two authors votes, exactly once. A missing answer means no vote at all.
      if (isContest) {
        const labels = await tv
          .getByRole('img', { name: /’s vote$/ })
          .evaluateAll((all) => all.map((img) => img.getAttribute('alt')));
        const expected = voters.map(byName).filter((name) => !authors.includes(name));
        expect(labels.sort()).toEqual(expected.map((name) => `${name}’s vote`).sort());
      }
    }
    return shown;
  }

  async function expectScoreboard(round: number) {
    await expect(tv.getByRole('heading', { name: `Scores after round ${round}` })).toBeVisible({
      timeout: 10_000,
    });
    const rows = await tv.getByTestId('scores').getByRole('listitem').allInnerTexts();
    const shown = rows.map((row) => tidy(row).match(/^\d+ (.+) ([\d,]+)$/));
    const totals = shown.map((row) => [row?.[1], Number(row?.[2]?.replace(',', ''))]);
    expect(Object.fromEntries(totals)).toEqual(Object.fromEntries(scores));
  }

  await tv.getByRole('button', { name: 'Start the show' }).click();

  // ---------- Round 1: everything goes wrong at once
  const sent: string[] = [];
  const answer = (i: number, nth: number) => {
    const text = `${byName(i)} one ${nth}`;
    sent.push(text);
    return text;
  };
  const slow = [NEVER_SENDS, LAST_SECOND].map(async (i) => {
    await type(phone(i), 1, answer(i, 1));
    await send(phone(i));
    // One leaves this here, and it should go in by itself when the clock stops.
    await type(phone(i), 2, answer(i, 2));
  });
  const behaved = [0, 7].map(async (i) => {
    for (const nth of [1, 2]) {
      await type(phone(i), nth, answer(i, nth));
      await send(phone(i));
    }
  });
  const refreshed = (async () => {
    await type(phone(REFRESHES), 1, answer(REFRESHES, 1));
    await send(phone(REFRESHES));
    await expect(phone(REFRESHES).getByText('2 of 2', { exact: true })).toBeVisible();
    await phone(REFRESHES).reload();
    await type(phone(REFRESHES), 2, answer(REFRESHES, 2));
    await send(phone(REFRESHES));
  })();
  const closed = (async () => {
    await type(phone(CLOSES_TAB), 1, answer(CLOSES_TAB, 1));
    await send(phone(CLOSES_TAB));
    await expect(phone(CLOSES_TAB).getByText('2 of 2', { exact: true })).toBeVisible();
    const old = phone(CLOSES_TAB);
    await old.close();
    phones[CLOSES_TAB] = await comeBack(old, code, byName(CLOSES_TAB));
    await type(phone(CLOSES_TAB), 2, answer(CLOSES_TAB, 2));
    await send(phone(CLOSES_TAB));
  })();
  const doubled = (async () => {
    for (const nth of [1, 2]) {
      await type(phone(DOUBLE_TAPS), nth, answer(DOUBLE_TAPS, nth));
      await phone(DOUBLE_TAPS).getByRole('button', { name: 'Send it' }).dblclick();
    }
  })();
  const wandered = phone(WANDERS_OFF);
  await wandered.close();
  // Somebody else is closing and reopening a tab at the same time, so look for this player.
  const missing = tv
    .getByRole('list', { name: 'Players' })
    .getByRole('listitem')
    .filter({ hasText: byName(WANDERS_OFF) });
  await expect(missing.getByText('Away', { exact: true })).toBeVisible();
  await Promise.all([...slow, ...behaved, refreshed, closed, doubled]);
  // The TV drops out too, in the middle of the round.
  await tv.reload();
  await expect(tv.getByRole('heading', { name: 'Write your answers' })).toBeVisible();
  // The other one taps "Send it" with a second to go.
  const late = phone(LAST_SECOND);
  await expect(late.getByRole('timer')).toHaveText('1', { timeout: 20_000 });
  await late.getByRole('button', { name: 'Send it' }).click({ timeout: 900 });

  const present = NAMES.map((_, i) => i).filter((i) => i !== WANDERS_OFF);
  const shown = await playRound(1, present, 8);
  for (const text of sent) expect(shown).toContain(text);
  expect(sent).toHaveLength(14);
  await expectScoreboard(1);

  // ---------- Round 2: they come back, and everyone plays
  phones[WANDERS_OFF] = await comeBack(wandered, code, byName(WANDERS_OFF));
  await Promise.all(
    NAMES.map(async (name, i) => {
      for (const nth of [1, 2]) {
        await type(phone(i), nth, `${name} two ${nth}`);
        await send(phone(i));
      }
    }),
  );
  const everyone = NAMES.map((_, i) => i);
  const second = await playRound(2, everyone, 8);
  expect(new Set(second.filter((text) => text.includes(' two '))).size).toBe(16);
  await expectScoreboard(2);

  // ---------- Final
  await Promise.all(
    everyone.map(async (i) => {
      await phone(i)
        .getByLabel('Your answer')
        .fill(`${byName(i)} final`);
      await send(phone(i));
    }),
  );
  await expect(tv.locator('.final-card')).toHaveCount(8);
  const ballots = await Promise.all(
    everyone.map(async (i) => {
      const choice = phone(i)
        .locator('.choices button:enabled')
        .nth(i % 3);
      const answer = await choice.locator('.choice-text').innerText();
      await choice.dblclick({ timeout: 8000 });
      return tidy(answer);
    }),
  );
  await expect(tv.getByText('Adding up the scores…')).toBeVisible();
  const finals = await tv.locator('.final-points').allInnerTexts();
  expect(finals).toHaveLength(8);
  for (const result of finals) {
    const author = tidy(result).replace(/ \+[\d,]+$/, '');
    const votes = ballots.filter((answer) => answer === `${author} final`).length;
    award(result, Math.round((votes / 8) * 3000));
  }
  const best = Math.max(...scores.values());
  const winners = NAMES.filter((name) => scores.get(name) === best);
  const title = tv.getByRole('heading', { name: /(wins|share) the night/ });
  await expect(title).toBeVisible({ timeout: 20_000 });
  for (const name of NAMES) {
    const isNamed = (await title.innerText()).includes(name);
    expect(isNamed, name).toBe(winners.includes(name));
  }
  await expect(tv.getByText(best.toLocaleString('en-GB'), { exact: true })).toBeVisible();

  await tv.getByRole('button', { name: 'Play again' }).click();
  await expect(tv.getByText('8 of 8')).toBeVisible();
});
