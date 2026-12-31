import type { Page } from '@playwright/test';
import { expect, test } from './room';

async function write(phone: Page | undefined, text: string) {
  if (!phone) throw new Error('No such phone');
  await phone.getByLabel('Your answer').fill(text);
  await phone.getByRole('button', { name: 'Send it' }).click();
}

async function answerRound(phones: Page[], round: number) {
  await Promise.all(
    phones.map(async (phone, i) => {
      await expect(phone.getByText('1 of 2', { exact: true })).toBeVisible();
      await write(phone, `R${round} P${i} first`);
      await expect(phone.getByText('2 of 2', { exact: true })).toBeVisible();
      await write(phone, `R${round} P${i} second`);
    }),
  );
}

async function voteForA(phone: Page | undefined) {
  if (!phone) throw new Error('No voter');
  await phone
    .getByRole('button', { name: /R\d P\d/ })
    .first()
    .click();
}

/** With three players there is one voter per matchup. They pick A, so A gets every point. */
async function playMatchup(
  tv: Page,
  phones: Page[],
  { corner, round }: { corner: string; round: number },
  scores: Map<string, number>,
) {
  await expect(tv.getByText(corner, { exact: true })).toBeVisible();
  await expect(tv.getByText('0 of 1 votes in')).toBeVisible();
  const isVoting = await Promise.all(
    phones.map(async (phone) => {
      const onStage = phone.getByRole('heading', { name: 'You’re on stage' });
      const question = phone.getByText('Which is funnier?');
      await expect(onStage.or(question)).toBeVisible();
      return question.isVisible();
    }),
  );
  expect(isVoting.filter(Boolean)).toHaveLength(1);
  await voteForA(phones[isVoting.indexOf(true)]);

  const pills = tv.getByTestId('points');
  await expect(pills).toHaveCount(2);
  // Worked out from the vote and the round, not read from the screen.
  const expected = [1000 * round, 0];
  for (const [i, pill] of (await pills.allInnerTexts()).entries()) {
    const [, name = '', points = ''] = pill.match(/^(.+) \+([\d,]+)$/) ?? [];
    const earned = expected[i] ?? 0;
    expect(Number(points.replace(',', ''))).toBe(earned);
    scores.set(name, (scores.get(name) ?? 0) + earned);
  }
}

async function expectScoreboard(tv: Page, scores: Map<string, number>) {
  const rows = await tv.getByTestId('scores').getByRole('listitem').allInnerTexts();
  const shown = rows.map((row) => row.replace(/,/g, '').split(/\s+/).filter(Boolean));
  const totals = Object.fromEntries(shown.map(([, name, total]) => [name, Number(total)]));
  expect(totals).toEqual(Object.fromEntries(scores));
}

test('a complete game with three players, then another with a latecomer', async ({
  openRoom,
  openPhone,
}) => {
  test.setTimeout(90_000);
  const { tv, phones, code } = await openRoom(['Jo', 'Dan', 'Priya'], {
    query: '?reveal=3&scoreboard=3',
  });
  await tv.getByRole('button', { name: 'Start the show' }).click();

  const scores = new Map<string, number>();
  for (const round of [1, 2]) {
    await expect(tv.getByRole('heading', { name: 'Write your answers' })).toBeVisible();
    await answerRound(phones, round);
    for (const number of [1, 2, 3]) {
      await playMatchup(tv, phones, { corner: `${number} of 3`, round }, scores);
    }
    await expect(tv.getByRole('heading', { name: `Scores after round ${round}` })).toBeVisible();
    await expectScoreboard(tv, scores);
  }

  // The final: everyone votes for the first answer that is not their own.
  await expect(tv.getByText('One prompt for everyone')).toBeVisible();
  await Promise.all(phones.map((phone, i) => write(phone, `Final from ${i}`)));
  await Promise.all(
    phones.map(async (phone, i) => {
      await expect(phone.getByText('Pick your favourite')).toBeVisible();
      await expect(phone.getByRole('button', { name: `Final from ${i} (yours)` })).toBeDisabled();
      await phone.getByRole('button', { name: 'Final from', disabled: false }).first().click();
    }),
  );
  await expect(tv.getByText('Adding up the scores…')).toBeVisible();
  await expect(tv.getByRole('heading', { name: /(wins|share) the night/ })).toBeVisible({
    timeout: 15_000,
  });
  for (const phone of phones) await expect(phone.getByText('Stay put')).toBeVisible();

  await tv.getByRole('button', { name: 'Play again' }).click();
  await expect(tv.getByText('3 of 8')).toBeVisible();
  const late = await openPhone(`/?room=${code}`);
  await late.getByLabel('Your name').fill('Theo');
  await late.getByRole('button', { name: 'Join the show' }).click();
  await expect(tv.getByText('4 of 8')).toBeVisible();
  await tv.getByRole('button', { name: 'Start the show' }).click();
  for (const phone of [...phones, late]) {
    await expect(phone.getByLabel('Your answer')).toBeVisible();
  }
});

test('a player who does nothing does not hold up the show', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Idle'], {
    query: '?answer=5&vote=3&reveal=2',
  });
  await tv.getByRole('button', { name: 'Start the show' }).click();
  const [jo, dan] = phones;
  if (!jo || !dan) throw new Error('Missing players');
  await write(jo, 'Prompt one');
  await expect(jo.getByText('2 of 2', { exact: true })).toBeVisible();
  // Left in the box, not sent. It should go in by itself when time runs out.
  await jo.getByLabel('Your answer').fill('Half-finished thought');
  await expect(tv.getByRole('heading', { name: 'Scores after round 1' })).toBeVisible({
    timeout: 25_000,
  });
  const winner = tv.getByTestId('scores').getByRole('listitem').first();
  await expect(winner).toContainText('Jo');
  await expect(winner).toContainText('2,000');
});

test('a phone that refreshes mid-round keeps the answer it sent, and the one being typed', async ({
  openRoom,
}) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  await write(jo, 'Already sent');
  await expect(jo.getByText('2 of 2', { exact: true })).toBeVisible();
  await expect(jo.getByLabel('Your answer')).toHaveValue('');
  await jo.getByLabel('Your answer').fill('Half a thought');
  await jo.reload();
  await expect(jo.getByText('2 of 2', { exact: true })).toBeVisible();
  await expect(jo.getByLabel('Your answer')).toHaveValue('Half a thought');
});

test('“Send it” stays on screen above an open keyboard, however long the prompt', async ({
  openRoom,
}) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya']);
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  // As long as the admin panel allows.
  const longest =
    'What the extraordinarily disappointed grandmother whispered to a vicar during that wedding';
  await jo.routeWebSocket(/:3001|execute-api/, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((data) => {
      const message = JSON.parse(String(data));
      for (const mine of message.view?.phase.yours ?? []) mine.prompt = longest;
      socket.send(JSON.stringify(message));
    });
  });
  await jo.reload();
  await expect(jo.getByRole('heading', { name: 'You’re in, Jo' })).toBeVisible();
  await tv.getByRole('button', { name: 'Start the show' }).click();
  // It only shrinks when there is no room.
  await expect(jo.getByText(longest)).toHaveCSS('font-size', '30px');

  // Less than an iPhone SE has left once its keyboard and address bar are showing.
  await jo.setViewportSize({ width: 375, height: 320 });
  await jo.getByLabel('Your answer').focus();
  await expect(jo.getByRole('button', { name: 'Send it' })).toBeInViewport({ ratio: 1 });
  await expect(jo.getByRole('heading')).toBeInViewport({ ratio: 1 });
  await jo.getByLabel('Your answer').pressSequentially('Hello');
  await expect(jo.getByText('5 of 45')).toBeInViewport({ ratio: 1 });
  const isCutOff = await jo
    .getByText(longest)
    .evaluate(
      (text) => text.scrollHeight > text.clientHeight || text.scrollWidth > text.clientWidth,
    );
  expect(isCutOff).toBe(false);
});

test('player text is shown as text, never run as HTML', async ({ openRoom }) => {
  const nasty = '<img src=x onerror=document.title="hacked">';
  const { tv, phones } = await openRoom(['<b>Jo</b>', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  await Promise.all(
    phones.map(async (phone) => {
      await write(phone, nasty);
      await expect(phone.getByText('2 of 2', { exact: true })).toBeVisible();
      await write(phone, nasty);
    }),
  );
  await expect(tv.getByText(nasty)).toHaveCount(2);
  await expect(tv).toHaveTitle('Mattbox');
});

test('nothing moves for people who have asked for less motion', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  await answerRound(phones, 1);
  await expect(tv.getByText('Vote on your phone')).toBeVisible();
  const moving = () => tv.evaluate(() => document.getAnimations().length);
  await expect.poll(moving).toBeGreaterThan(0);
  await tv.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(moving).toBe(0);
});

test('a result waits for a TV that dropped out just before it', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya'], { query: '?reveal=3' });
  await tv.getByRole('button', { name: 'Start the show' }).click();
  await answerRound(phones, 1);
  await expect(tv.getByText('0 of 1 votes in')).toBeVisible();
  await tv.goto('about:blank');

  const isVoting = await Promise.all(
    phones.map(async (phone) => {
      const question = phone.getByText('Which is funnier?');
      await expect(question.or(phone.getByText('You’re on stage'))).toBeVisible();
      return question.isVisible();
    }),
  );
  await voteForA(phones[isVoting.indexOf(true)]);
  for (const phone of phones) {
    await expect(phone.getByText('The big screen has dropped out')).toBeVisible();
  }
  // Well past the time that the result gets.
  await tv.waitForTimeout(6000);
  for (const phone of phones) {
    await expect(phone.getByText('The big screen has dropped out')).toBeVisible();
  }

  await tv.goBack();
  await expect(tv.getByTestId('points')).toHaveCount(2);
  await expect(tv.getByText('2 of 3', { exact: true })).toBeVisible();
});
