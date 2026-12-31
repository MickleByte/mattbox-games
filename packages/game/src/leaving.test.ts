import { describe, expect, test } from 'vitest';
import {
  activePlayers,
  addPlayer,
  leaverByToken,
  memberByConnection,
  memberByToken,
  type Room,
  setConnection,
} from './room';
import {
  endGame,
  leadOn,
  leaveShow,
  playAgain,
  removePlayer,
  submitAnswer,
  submitVote,
  waitingFor,
} from './show';
import {
  authorsOnStage,
  context,
  expire,
  lobbyOf,
  sketchingWith,
  startedWith,
  takeTurn,
  takeTurns,
} from './testing';
import { viewFor } from './view';

const names = (room: Room) => activePlayers(room).map(({ id }) => id);
const leave = (room: Room, id = 'p0') => leaveShow(room, id, context());
const scoreOf = (room: Room, id: string) => room.players.find((p) => p.id === id)?.score;

/** Joins again with the token that the phone kept. */
function comeBack(room: Room, id = 'p0'): Room {
  const token = room.players.find((player) => player.id === id)?.token ?? '';
  const member = leaverByToken(room, token);
  if (!member) throw new Error('No way back');
  return setConnection(room, member, { connectionId: 'again', connectedAt: 9 });
}

/** The first moment of each phase, in a game where everyone runs out of time or does their turn. */
function phasesOf(start: Room): [string, Room][] {
  const phases = new Map<string, Room>();
  for (let room = start; ; ) {
    const { name } = room.phase;
    if (!phases.has(name)) phases.set(name, room);
    if (name === 'winner') return [...phases];
    if (name === 'answering' || name === 'sketching' || name === 'captioning') {
      room = name === 'answering' ? answerAll(room) : takeTurns(room);
    } else if (name === 'final-answering') room = answerAll(room);
    else room = expire(room);
  }
}

function answerAll(room: Room): Room {
  const { phase, step } = room;
  let next = room;
  for (const { id } of room.players) {
    const prompts =
      phase.name === 'answering'
        ? phase.matchups.flatMap(({ authors }, i) => (authors.includes(id) ? [i] : []))
        : [0];
    for (const prompt of prompts) {
      next = submit(next, id, step, prompt);
    }
  }
  return next;
}

const submit = (room: Room, id: string, step: number, prompt: number) =>
  submitAnswer(room, id, { step, prompt, text: `${id} ${prompt}` }, context());

const PHASES: [string, Room][] = [
  ...phasesOf(startedWith(5)).map(([name, room]) => [`Bagheads, ${name}`, room] as [string, Room]),
  ...phasesOf(sketchingWith(5)).map(
    ([name, room]) => [`Sketchy Lines, ${name}`, room] as [string, Room],
  ),
];

test('covers every phase of both games', () => {
  expect(PHASES.map(([name]) => name)).toEqual([
    ...[
      'answering',
      'voting',
      'reveal',
      'scoreboard',
      'final-answering',
      'final-voting',
      'final-reveal',
      'winner',
    ].map((name) => `Bagheads, ${name}`),
    ...['sketching', 'captioning', 'unrolling', 'picking', 'favourite', 'winner'].map(
      (name) => `Sketchy Lines, ${name}`,
    ),
  ]);
});

describe.each(PHASES)('leaving during %s', (_, room) => {
  const isOver = room.phase.name === 'winner';

  test.each(room.players.map(({ id }) => id))('nobody waits for %s, or hears from them', (id) => {
    const connectionId = room.players.find((player) => player.id === id)?.connectionId ?? '';
    const next = leave(room, id);
    expect(waitingFor(next)).not.toContain(id);
    expect(memberByConnection(next, connectionId)).toBeNull();
    if (isOver) return;
    // Exactly what everyone would see if the host had removed them.
    const removed = removePlayer(room, id, context());
    for (const { id: other } of activePlayers(next)) {
      const member = { role: 'player', id: other } as const;
      expect(viewFor(next, member, 0)).toEqual(viewFor(removed, member, 0));
    }
    expect(viewFor(next, { role: 'host' }, 0)).toEqual(viewFor(removed, { role: 'host' }, 0));
  });

  test('they can come back with their score', () => {
    const back = comeBack(leave(room));
    expect(names(back)).toEqual(names(room));
    expect(scoreOf(back, 'p0')).toBe(scoreOf(room, 'p0'));
    expect(back.players[0]).toEqual({
      ...room.players[0],
      connectionId: 'again',
      connectedAt: 9,
      returned: true,
    });
  });

  test('only joining again brings them back, not a late request for the old seat', () => {
    expect(memberByToken(leave(room), 'secret-0')).toBeNull();
  });

  test('they are not in the next show unless they come back', () => {
    expect(names(playAgain(endGame(leave(room))))).not.toContain('p0');
  });
});

test('leaving the lobby frees the place', () => {
  const room = leave(lobbyOf(8));
  expect(leaverByToken(room, 'secret-0')).toBeNull();
  const seat = { token: 'secret-0', connectionId: 'again', connectedAt: 9 };
  expect(addPlayer(room, { ...seat, id: 'new', name: 'Player 0' }).players).toHaveLength(8);
});

test('leaving once there is a winner does not change the result', () => {
  const over = endGame(startedWith(4));
  const seen = (room: Room) => viewFor(room, { role: 'host' }, 0).phase;
  expect(seen(leave(over))).toEqual(seen(over));
});

test('someone who left during the show cannot come back to change who won', () => {
  const room = startedWith(4);
  const ahead = {
    ...room,
    players: room.players.map((player) => ({ ...player, score: player.id === 'p0' ? 9000 : 10 })),
  };
  const over = endGame(leave(ahead));
  expect(over.phase.name).toBe('winner');
  expect(leaverByToken(over, 'secret-0')).toBeNull();
});

test('the show ends when fewer than three are left', () => {
  expect(leave(startedWith(3)).phase.name).toBe('winner');
  const lobby = leave(sketchingWith(3));
  expect(lobby.phase.name).toBe('lobby');
  expect(names(lobby)).toEqual(['p1', 'p2']);
});

test('someone removed by the host has no way back', () => {
  const room = removePlayer(startedWith(4), 'p0', context());
  expect(leaverByToken(room, 'secret-0')).toBeNull();
});

test('someone who comes back can still do what they had not done', () => {
  const room = comeBack(leave(sketchingWith(4)));
  expect(waitingFor(room)).toContain('p0');
  expect(waitingFor(takeTurn(room, 'p0'))).not.toContain('p0');
});

describe('coming back to a vote', () => {
  const votesIn = (room: Room) => {
    const { phase } = viewFor(room, { role: 'host' }, 0);
    return phase.name === 'voting' ? phase.votes : 'not voting';
  };
  const vote = (room: Room, id: string) =>
    submitVote(room, id, { step: room.step, choice: 0 }, context());
  const voting = phasesOf(startedWith(4)).find(([name]) => name === 'voting')?.[1] as Room;
  const authors = authorsOnStage(voting);
  const voters = names(voting).filter((id) => !authors.includes(id));

  test.each(names(voting))('the count does not give away what %s wrote', (id) => {
    let room = leave(voting, id);
    for (const voter of voters.filter((other) => other !== id)) room = vote(room, voter);
    room = comeBack(room, id);
    expect(votesIn(room)).toBeNull();
    if (voters.includes(id)) room = vote(room, id);
    expect(votesIn(room)).toBeNull();
    expect(room.step).toBe(voting.step);
  });

  test('a vote from someone who came back counts', () => {
    const [voter = ''] = voters;
    const back = vote(comeBack(leave(voting, voter), voter), voter);
    expect(waitingFor(back)).not.toContain(voter);
  });

  test('the count is shown again in the next round', () => {
    let room = comeBack(leave(voting));
    while (room.phase.name !== 'answering') room = expire(room);
    room = answerAll(room);
    expect(votesIn(room)).toEqual({ in: 0, needed: 2 });
  });
});

test('the chain of someone who comes back is theirs to lead again', () => {
  const chain = PHASES.find(([, { phase }]) => phase.name === 'unrolling')?.[1];
  const starter = chain?.players.find(({ id }) => {
    const { phase } = viewFor(chain, { role: 'player', id }, 0);
    return phase.name === 'unrolling' && phase.starter === id;
  })?.id;
  if (!chain || !starter) throw new Error('No chain');
  const lead = (room: Room) => leadOn(room, starter, room.step, context());
  expect(() => lead(leave(chain, starter))).toThrow();
  expect(lead(comeBack(leave(chain, starter), starter)).step).toBeGreaterThan(chain.step);
});
