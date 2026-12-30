import { expect, test } from 'vitest';
import type { Member, Room } from './room';
import { setConnection } from './room';
import { submitAnswer, submitVote, timeUp } from './show';
import { authorsOnStage, context, lobbyOf, phaseOf, startedWith } from './testing';
import { viewFor } from './view';

const everyone = (room: Room): Member[] => [
  { role: 'host' },
  ...room.players.map(({ id }) => ({ role: 'player', id }) as const),
];

function voting(count: number): Room {
  let room = startedWith(count);
  phaseOf(room, 'answering').matchups.forEach(({ authors }, prompt) => {
    for (const id of authors) {
      const message = { step: room.step, prompt, text: `Answer ${prompt}` };
      room = submitAnswer(room, id, message, context());
    }
  });
  return room;
}

test('tokens and connections never appear, whoever is looking', () => {
  for (const room of [lobbyOf(4), startedWith(4), voting(4)]) {
    for (const member of everyone(room)) {
      expect(JSON.stringify(viewFor(room, member, 0))).not.toMatch(/secret|phone-|"tv"/);
    }
  }
});

test('shows who is disconnected', () => {
  const room = setConnection(lobbyOf(3), { role: 'player', id: 'p1' }, null);
  const { players } = viewFor(room, { role: 'host' }, 0);
  expect(players.map(({ connected }) => connected)).toEqual([true, false, true]);
});

test('while writing, phones get only their own two prompts and the TV gets none', () => {
  const room = startedWith(5);
  const { matchups } = phaseOf(room, 'answering');
  for (const member of everyone(room)) {
    const { phase } = viewFor(room, member, 0);
    if (phase.name !== 'answering') throw new Error('Not answering');
    const expected =
      member.role === 'host' ? [] : matchups.filter((m) => m.authors.includes(member.id));
    expect(phase.yours.map(({ prompt }) => prompt)).toEqual(expected.map(({ prompt }) => prompt));
  }
});

test('while voting, nothing says who wrote what except to the authors themselves', () => {
  const room = voting(5);
  const authors = authorsOnStage(room);
  for (const member of everyone(room)) {
    const { phase } = viewFor(room, member, 0);
    if (phase.name !== 'voting') throw new Error('Not voting');
    const isAuthor = member.role === 'player' && authors.includes(member.id);
    expect(phase.youWroteOne).toBe(isAuthor);
    // The whole phase, for everyone, without a single player ID in it.
    expect(JSON.stringify(phase)).not.toMatch(/"p\d"/);
  }
});

test('the final hides authors until the reveal, except which answer is your own', () => {
  let room = startedWith(4);
  while (room.phase.name !== 'final-answering') {
    const { phase } = room;
    if (!('deadline' in phase)) throw new Error(`Stuck in ${phase.name}`);
    room = timeUp(room, room.step, context(phase.deadline));
  }
  // The clock has moved on, so answer at the time this phase began.
  const { deadline } = room.phase;
  for (const { id } of room.players) {
    const message = { step: room.step, prompt: 0, text: `Final by ${id.replace('p', 'number ')}` };
    room = submitAnswer(room, id, message, context(deadline - 1));
  }
  const { entries } = phaseOf(room, 'final-voting');
  for (const member of everyone(room)) {
    const { phase } = viewFor(room, member, 0);
    if (phase.name !== 'final-voting') throw new Error(`In ${phase.name}`);
    expect(phase.answers).toEqual(entries.map(({ text }) => text));
    const own = entries.findIndex(({ author }) => member.role === 'player' && author === member.id);
    expect(phase.yourAnswer).toBe(own === -1 ? null : own);
    expect(JSON.stringify(phase)).not.toMatch(/"p\d"/);
  }

  room = timeUp(room, room.step, context(phaseOf(room, 'final-voting').deadline));
  const { phase } = viewFor(room, { role: 'host' }, 0);
  if (phase.name !== 'final-reveal') throw new Error(`In ${phase.name}`);
  const shown = phase.answers.map(({ author, text }) => [author, text]);
  expect(shown.sort()).toEqual(entries.map(({ author, text }) => [author, text]).sort());
});

test('the reveal names authors and voters', () => {
  let room = voting(3);
  const authors = authorsOnStage(room);
  const voter = room.players.find(({ id }) => !authors.includes(id))?.id ?? '';
  room = submitVote(room, voter, { step: room.step, choice: 1 }, context());
  const { phase } = viewFor(room, { role: 'host' }, 0);
  expect(phase).toMatchObject({
    name: 'reveal',
    number: 1,
    of: 3,
    answers: [
      { author: authors[0], voters: [], points: 0 },
      { author: authors[1], voters: [voter], points: 1000 },
    ],
  });
});

test('the clock on screen stops a second early, and never goes below zero', () => {
  const room = startedWith(3);
  const remaining = (now: number) => {
    const { phase } = viewFor(room, { role: 'host' }, now);
    return 'remainingMs' in phase ? phase.remainingMs : null;
  };
  expect(remaining(0)).toBe(89_000);
  expect(remaining(89_500)).toBe(0);
  expect(timeUp(room, room.step, context(89_500))).toBe(room);
});
