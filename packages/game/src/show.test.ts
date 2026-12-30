import { describe, expect, test } from 'vitest';
import type { Room } from './room';
import { playAgain, startShow, submitAnswer, submitVote, timeUp } from './show';
import { authorsOnStage, context, lobbyOf, PACK, phaseOf, startedWith } from './testing';
import { viewFor } from './view';

const reason = (value: string) => expect.objectContaining({ reason: value });
const answer = (room: Room, id: string, prompt: number, text = `${id} on ${prompt}`, now = 0) =>
  submitAnswer(room, id, { step: room.step, prompt, text }, context(now));
const vote = (room: Room, id: string, choice: number, now = 0) =>
  submitVote(room, id, { step: room.step, choice }, context(now));

/** Lets the clock run out on the current phase. */
function expire(room: Room): Room {
  const deadline = 'deadline' in room.phase ? room.phase.deadline : 0;
  return timeUp(room, room.step, context(deadline));
}

/** Has each player answer their prompts, apart from those listed as idle. */
function answerAll(room: Room, idle: string[] = []): Room {
  let next = room;
  phaseOf(room, 'answering').matchups.forEach(({ authors }, prompt) => {
    for (const id of authors) if (!idle.includes(id)) next = answer(next, id, prompt);
  });
  return next;
}

/** Everyone who can vote picks the same side. */
function voteAll(room: Room, choice: 0 | 1): Room {
  const authors = authorsOnStage(room);
  return room.players
    .filter(({ id }) => !authors.includes(id))
    .reduce((next, { id }) => vote(next, id, choice), room);
}

function toFinal(room: Room): Room {
  let next = room;
  while (next.phase.name !== 'final-answering') next = expire(next);
  return next;
}

describe('starting', () => {
  test('needs three players', () => {
    expect(() => startShow(lobbyOf(2), PACK, context())).toThrow(reason('too-few'));
    expect(startedWith(3).phase.name).toBe('answering');
  });

  test('pressing start twice changes nothing', () => {
    const started = startedWith(3);
    expect(startShow(started, PACK, context())).toBe(started);
  });
});

describe('answering', () => {
  test('moves on once everyone has finished', () => {
    const room = startedWith(4);
    expect(answerAll(room, ['p0']).phase.name).toBe('answering');
    expect(answerAll(room).phase.name).toBe('voting');
  });

  test('an idle player does not hold up the show', () => {
    const room = answerAll(startedWith(3), ['p0']);
    expect(['voting', 'reveal']).toContain(expire(room).phase.name);
  });

  test('keeps the first of two answers to the same prompt', () => {
    const room = startedWith(3);
    const prompt = phaseOf(room, 'answering').matchups.findIndex((m) => m.authors.includes('p0'));
    const once = answer(room, 'p0', prompt, 'First');
    expect(answer(once, 'p0', prompt, 'Second')).toBe(once);
  });

  test('refuses an answer to somebody else’s prompt', () => {
    const room = startedWith(4);
    const prompt = phaseOf(room, 'answering').matchups.findIndex((m) => !m.authors.includes('p0'));
    expect(() => answer(room, 'p0', prompt)).toThrow(reason('bad-message'));
    expect(() => answer(room, 'p0', 99)).toThrow(reason('bad-message'));
  });

  test.each(['', '   ', 'x'.repeat(46)])('refuses the answer %j', (text) => {
    const room = startedWith(3);
    expect(() => answer(room, 'p0', 0, text)).toThrow(reason('answer-invalid'));
  });

  test('refuses late answers, and ones meant for an earlier phase', () => {
    const room = startedWith(3);
    const { deadline } = phaseOf(room, 'answering');
    expect(() => answer(room, 'p0', 0, 'Late', deadline)).toThrow(reason('too-late'));
    const old = { step: room.step - 1, prompt: 0, text: 'Old' };
    expect(() => submitAnswer(room, 'p0', old, context())).toThrow(reason('too-late'));
  });
});

describe('the clock', () => {
  test('early, repeated and outdated reports are harmless', () => {
    const room = startedWith(3);
    const { deadline } = phaseOf(room, 'answering');
    expect(timeUp(room, room.step, context(deadline - 1))).toBe(room);
    const moved = timeUp(room, room.step, context(deadline));
    expect(moved.step).toBe(room.step + 1);
    expect(timeUp(moved, room.step, context(deadline))).toBe(moved);
  });

  test('skips matchups that nobody answered', () => {
    expect(expire(startedWith(3)).phase).toMatchObject({ name: 'scoreboard', round: 1 });
  });

  test('a lone answer wins without a vote', () => {
    let room = startedWith(3);
    const author = phaseOf(room, 'answering').matchups[1]?.authors[0] ?? '';
    room = expire(answer(room, author, 1, 'Only me'));
    expect(room.phase).toMatchObject({ name: 'reveal', index: 1 });
    expect(room.players.find(({ id }) => id === author)?.score).toBe(1000);
    expect(expire(room).phase.name).toBe('scoreboard');
  });
});

describe('voting', () => {
  test('authors cannot vote on their own matchup', () => {
    const room = answerAll(startedWith(4));
    for (const id of authorsOnStage(room)) {
      expect(() => vote(room, id, 0)).toThrow(reason('cannot-vote'));
    }
  });

  test('one vote each, and the first one counts', () => {
    const room = answerAll(startedWith(5));
    const authors = authorsOnStage(room);
    const voter = room.players.find(({ id }) => !authors.includes(id))?.id ?? '';
    const once = vote(room, voter, 0);
    expect(vote(once, voter, 1)).toBe(once);
  });

  test.each([-1, 2, 0.5])('refuses the choice %j', (choice) => {
    const room = answerAll(startedWith(3));
    const authors = authorsOnStage(room);
    const voter = room.players.find(({ id }) => !authors.includes(id))?.id ?? '';
    expect(() => vote(room, voter, choice)).toThrow(reason('cannot-vote'));
  });

  test('scores once, as soon as the last vote is in', () => {
    const room = voteAll(answerAll(startedWith(4)), 0);
    const { matchups, results } = phaseOf(room, 'reveal');
    expect(results.map(({ points }) => points)).toEqual([1250, 0]);
    const total = room.players.reduce((sum, { score }) => sum + score, 0);
    expect(total).toBe(1250);
    expect(room.players.find(({ id }) => id === matchups[0]?.authors[0])?.score).toBe(1250);
  });
});

describe('the final', () => {
  const finalVote = () =>
    ['p0', 'p1', 'p2', 'p3'].reduce((room, id) => answer(room, id, 0), toFinal(startedWith(4)));
  const entryOf = (room: Room, id: string) =>
    phaseOf(room, 'final-voting').entries.findIndex(({ author }) => author === id);

  test('nobody can vote for themselves', () => {
    const room = finalVote();
    expect(() => vote(room, 'p0', entryOf(room, 'p0'))).toThrow(reason('cannot-vote'));
    expect(() => vote(room, 'p0', 9)).toThrow(reason('cannot-vote'));
  });

  test('is worth triple, and can end in a draw', () => {
    let room = finalVote();
    for (const [voter, target] of [
      ['p0', 'p1'],
      ['p1', 'p0'],
      ['p2', 'p1'],
      ['p3', 'p0'],
    ] as const) {
      room = vote(room, voter, entryOf(room, target));
    }
    room = expire(room);
    const { phase } = viewFor(room, { role: 'host' }, 0);
    if (phase.name !== 'winner') throw new Error('No winner');
    expect(phase.standings.map(({ score, rank }) => [score, rank])).toEqual([
      [1500, 1],
      [1500, 1],
      [0, 3],
      [0, 3],
    ]);
  });

  test('a single entry wins outright', () => {
    const room = expire(answer(toFinal(startedWith(3)), 'p1', 0));
    expect(phaseOf(room, 'final-reveal').points).toEqual([3000]);
  });
});

test.each([3, 4, 5, 6, 7, 8])('a whole game with %i players, then another', (count) => {
  let room = startedWith(count, count);
  const seen: string[] = [];
  const phases = new Set<string>();
  for (let moves = 0; room.phase.name !== 'winner'; moves++) {
    expect(moves).toBeLessThan(100);
    phases.add(room.phase.name);
    if (room.phase.name === 'answering') {
      seen.push(...room.phase.matchups.map(({ prompt }) => prompt));
      room = answerAll(room);
    } else if (room.phase.name === 'voting') room = voteAll(room, moves % 2 === 0 ? 0 : 1);
    else room = expire(room);
  }
  expect(phases.size).toBe(6);
  expect(new Set(seen).size).toBe(count * 2);
  expect(room.players.some(({ score }) => score > 0)).toBe(true);

  const again = startShow(playAgain(room), PACK, context());
  expect(again.players.map(({ id }) => id)).toEqual(room.players.map(({ id }) => id));
  expect(again.players.every(({ score }) => score === 0)).toBe(true);
  const next = phaseOf(again, 'answering').matchups.map(({ prompt }) => prompt);
  expect(next.filter((prompt) => seen.includes(prompt))).toEqual([]);
});

test('play again does nothing until there is a winner', () => {
  const room = startedWith(3);
  expect(playAgain(room)).toBe(room);
});
