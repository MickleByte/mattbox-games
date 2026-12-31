import { expect, test } from 'vitest';
import type { Member, Room } from './room';
import { setConnection } from './room';
import { markShown, submitAnswer, submitVote, timeUp } from './show';
import { authorsOnStage, context, expire, lobbyOf, phaseOf, startedWith } from './testing';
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
    room = expire(room);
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

  room = expire(room);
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

test('the clock stops two seconds early, and the show moves on once answers are in', () => {
  const room = startedWith(3);
  const clock = (now: number) => {
    const { phase } = viewFor(room, { role: 'host' }, now);
    return 'remainingMs' in phase ? [phase.remainingMs, phase.movesOnInMs] : null;
  };
  expect(clock(0)).toEqual([88_000, 91_500]);
  expect(clock(89_500)).toEqual([0, 2_000]);
  expect(timeUp(room, room.step, context(91_499))).toBe(room);
  expect(clock(91_500)).toEqual([0, 0]);
  expect(timeUp(room, room.step, context(91_500))).not.toBe(room);
});

test('phones are not told a result until the TV has shown it', () => {
  const jo = { role: 'player', id: 'p0' } as const;
  const seen: string[] = [];
  for (let room = expire(voting(4)); ; room = expire(room)) {
    const { name } = room.phase;
    if (name === 'reveal' || name === 'final-reveal' || name === 'winner') {
      seen.push(name);
      const { phase } = viewFor(room, jo, 0);
      expect(phase.name).toBe('suspense');
      expect(JSON.stringify(phase)).not.toMatch(/"p\d"|points|score|voters/);
      expect(viewFor(room, { role: 'host' }, 0).phase.name).toBe(name);
      // A message about an earlier step does not count.
      expect(markShown(room, room.step - 1, context())).toBe(room);
      expect(viewFor(markShown(room, room.step, context()), jo, 0).phase.name).toBe(name);
    }
    if (name === 'winner') break;
  }
  expect(new Set(seen)).toEqual(new Set(['reveal', 'final-reveal', 'winner']));
});

test('a reveal waits for a TV that has dropped out, and then gets its full time', () => {
  const seen: string[] = [];
  for (let room = voting(4); room.phase.name !== 'winner'; room = expire(room)) {
    const { name } = room.phase;
    if (name !== 'reveal' && name !== 'final-reveal') continue;
    seen.push(name);
    const length = name === 'reveal' ? 9000 : 18_000;
    const late = 1_000_000;
    expect(timeUp(room, room.step, context(late))).toBe(room);
    const tv = viewFor(room, { role: 'host' }, late).phase;
    expect(tv).toMatchObject({ name, remainingMs: length - 2000 });
    expect(tv).not.toHaveProperty('movesOnInMs');

    const shown = markShown(room, room.step, context(late));
    expect(viewFor(shown, { role: 'host' }, late).phase).toMatchObject({ movesOnInMs: length / 2 });
    expect(timeUp(shown, room.step, context(late + length / 2)).step).toBe(room.step + 1);
    // A TV that is on time does not make it any longer.
    const onTime = markShown(room, room.step, context());
    expect(onTime.phase).toEqual(room.phase);
  }
  expect(new Set(seen)).toEqual(new Set(['reveal', 'final-reveal']));
});
