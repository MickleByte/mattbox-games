import { describe, expect, test } from 'vitest';
import { added, type Chain } from './chain';
import type { Room } from './room';
import { endGame, leadOn, markShown, playAgain, removePlayer, skip, submitVote } from './show';
import { context, expire, phaseOf, sketchingWith, takeTurns } from './testing';
import { viewFor } from './view';

const TV = { role: 'host' } as const;
const player = (id: string) => ({ role: 'player', id }) as const;
const onTv = (room: Room) => viewFor(room, TV, 0).phase;
const refusal = (reason: string) => expect.objectContaining({ reason });
const scores = (room: Room) => Object.fromEntries(room.players.map(({ id, score }) => [id, score]));

/** A show that has got to its first reveal. Some players never sent anything. */
function revealing(count: number, idle: string[] = []): Room {
  let room = sketchingWith(count);
  while (room.phase.name === 'sketching' || room.phase.name === 'captioning') {
    room = takeTurns(room, { except: idle });
  }
  return room;
}

/** The chain on the TV, and who runs its reveal. */
function chainOn({ phase }: Room): { chain: Chain; starter: string } {
  if (!('chains' in phase && 'index' in phase)) throw new Error(`No chain in ${phase.name}`);
  const chain = phase.chains[phase.index] as Chain;
  return { chain, starter: chain.order[0] as string };
}

const tap = (room: Room) => leadOn(room, chainOn(room).starter, room.step, context());
const pick = (room: Room, choice: number, who = chainOn(room).starter) =>
  submitVote(room, who, { step: room.step, choice }, context());

function until(name: Room['phase']['name'], room: Room): Room {
  let now = room;
  while (now.phase.name !== name) now = now.phase.name === 'unrolling' ? tap(now) : expire(now);
  return now;
}

describe('unrolling a chain', () => {
  test('opens on the prompt and the first sketch, and says how many are to come', () => {
    const room = revealing(6);
    const { chain, starter } = chainOn(room);
    expect(onTv(room)).toMatchObject({
      name: 'unrolling',
      number: 1,
      of: 6,
      starter,
      prompt: chain.prompt,
      links: [{ sketch: `sketch-${starter}-0` }],
      left: 4,
    });
  });

  test.each([
    ['taps', tap],
    ['the clock', expire],
  ])('%s put up one link at a time, then ask for a favourite', (_, moveOn) => {
    let room = revealing(5);
    const { index } = phaseOf(room, 'unrolling');
    for (let shown = 1; shown <= 5; shown++) {
      const view = onTv(room);
      expect(view).toMatchObject({ name: 'unrolling', left: 5 - shown });
      expect('links' in view && view.links).toHaveLength(shown);
      const { step } = room;
      room = moveOn(room);
      expect(room.step).toBe(step + 1);
    }
    expect(room.phase).toMatchObject({ name: 'picking', index, pick: null });
  });

  test('a double tap, or a tap as time runs out, moves on once', () => {
    const room = revealing(4);
    const { starter } = chainOn(room);
    const once = tap(room);
    expect(leadOn(once, starter, room.step, context())).toBe(once);
    const byClock = expire(room);
    expect(leadOn(byClock, starter, room.step, context())).toBe(byClock);
  });

  test('nobody else can move it on', () => {
    const room = revealing(4);
    const others = room.players.filter(({ id }) => id !== chainOn(room).starter);
    for (const { id } of others) {
      expect(() => leadOn(room, id, room.step, context())).toThrow(refusal('bad-message'));
    }
  });

  test('there is nobody to move anything on at other times', () => {
    const sketching = sketchingWith(3);
    expect(() => leadOn(sketching, 'p0', sketching.step, context())).toThrow(
      refusal('bad-message'),
    );
    const picking = until('picking', revealing(3));
    expect(() => tap(picking)).toThrow(refusal('bad-message'));
  });

  test('the host can skip ahead', () => {
    const room = revealing(3);
    expect(phaseOf(skip(room, room.step, context()), 'unrolling').shown).toBe(2);
  });

  test('a turn that nobody took leaves no space', () => {
    let room = revealing(5, ['p0']);
    const { chains } = phaseOf(room, 'unrolling');
    for (const chain of chains) expect(added(chain).length).toBeLessThan(5);
    const { chain } = chainOn(room);
    room = until('picking', room);
    expect(onTv(room)).toMatchObject({ left: 0 });
    expect('links' in onTv(room) && onTv(room)).toMatchObject({
      links: added(chain).map(({ author, ...link }) => link),
    });
  });

  test('a chain whose first sketch is missing opens on the prompt alone', () => {
    let room = revealing(5, ['p0']);
    while (chainOn(room).starter !== 'p0') room = expire(room);
    expect(onTv(room)).toMatchObject({ name: 'unrolling', links: [] });
  });

  test('chains with nothing in them are left out', () => {
    let room = sketchingWith(3);
    // Only p1 ever sends anything, which leaves something of theirs in two chains.
    while (room.phase.name === 'sketching' || room.phase.name === 'captioning') {
      room = takeTurns(room, { except: ['p0', 'p2'] });
    }
    const { chains } = phaseOf(room, 'unrolling');
    expect(onTv(room)).toMatchObject({ of: chains.filter((c) => added(c).length > 0).length });
    expect(chains.filter((c) => added(c).length > 0).length).toBeLessThan(3);
  });

  test('if nobody sent anything, there is nothing to reveal', () => {
    expect(revealing(3, ['p0', 'p1', 'p2']).phase.name).toBe('winner');
  });
});

describe('picking a favourite', () => {
  test('everything that others made can be picked, and nothing else', () => {
    const room = until('picking', revealing(5));
    const { chain, starter } = chainOn(room);
    expect(onTv(room)).toMatchObject({ choices: [1, 2, 3, 4] });
    for (const choice of [-1, 0, 5, 0.5, Number.NaN]) {
      expect(() => pick(room, choice)).toThrow(refusal('cannot-vote'));
    }
    for (const choice of [1, 2, 3, 4]) {
      const after = pick(room, choice);
      const author = added(chain)[choice]?.author as string;
      expect(author).not.toBe(starter);
      expect(after.phase).toMatchObject({ name: 'favourite', pick: choice });
      expect(scores(after)).toMatchObject({ [author]: 1000 });
      expect(Object.values(scores(after)).filter(Boolean)).toEqual([1000]);
    }
  });

  test('only the starter can pick', () => {
    const room = until('picking', revealing(4));
    for (const { id } of room.players.filter((each) => each.id !== chainOn(room).starter)) {
      expect(() => pick(room, 1, id)).toThrow(refusal('cannot-vote'));
    }
  });

  test('without the first sketch, everything can be picked', () => {
    let room = revealing(5, ['p0']);
    while (chainOn(room).starter !== 'p0') room = expire(room);
    room = until('picking', room);
    const { chain } = chainOn(room);
    expect(onTv(room)).toMatchObject({ choices: added(chain).map((_, i) => i) });
  });

  test('no pick, no points, but everyone still learns who made what', () => {
    const room = expire(until('picking', revealing(4)));
    expect(onTv(room)).toMatchObject({ name: 'favourite', pick: null, points: 0 });
    expect(Object.values(scores(room))).toEqual([0, 0, 0, 0]);
  });

  test('with only the starter’s sketch, there is no pick', () => {
    let room = sketchingWith(3);
    room = takeTurns(room);
    while (room.phase.name === 'sketching' || room.phase.name === 'captioning') {
      room = expire(room);
    }
    expect(onTv(room)).toMatchObject({ name: 'unrolling', number: 1, left: 0 });
    room = tap(room);
    expect(onTv(room)).toMatchObject({ name: 'unrolling', number: 2, left: 0 });
    expect(tap(tap(room)).phase.name).toBe('winner');
  });

  test('when the starter has been removed, the clock runs the reveal and there is no pick', () => {
    let room = revealing(5);
    const { starter } = chainOn(room);
    room = removePlayer(room, starter, context());
    expect(() => leadOn(room, starter, room.step, context())).toThrow(refusal('bad-message'));
    while (room.phase.name === 'unrolling') room = expire(room);
    expect(room.phase).toMatchObject({ name: 'favourite', pick: null });
  });

  test('removing the starter as they pick moves the show on', () => {
    const room = until('picking', revealing(5));
    const after = removePlayer(room, chainOn(room).starter, context());
    expect(after.phase).toMatchObject({ name: 'favourite', pick: null });
  });

  test('removing someone else does not', () => {
    const room = until('picking', revealing(5));
    const other = room.players.find(({ id }) => id !== chainOn(room).starter)?.id as string;
    expect(removePlayer(room, other, context()).phase).toMatchObject({ name: 'picking' });
  });
});

describe('who made what', () => {
  /** Everything that a screen is sent, less the list of players. */
  const sent = (room: Room, id: string | null) =>
    JSON.stringify(viewFor(room, id ? player(id) : TV, 0).phase);

  test('is not sent to anyone until the pick', () => {
    let room = revealing(5);
    // IDs of real drawings say nothing about who made them.
    const phase = phaseOf(room, 'unrolling');
    const chains = phase.chains.map((chain) => ({
      ...chain,
      links: chain.links.map((link) => link && { author: link.author, sketch: 'drawing' }),
    }));
    room = { ...room, phase: { ...phase, chains } };
    while (room.phase.name !== 'favourite') {
      const { starter } = chainOn(room);
      const others = room.players.map(({ id }) => id).filter((id) => id !== starter);
      for (const id of [null, ...room.players.map((each) => each.id)]) {
        const view = sent(room, id);
        expect(view).not.toMatch(/author|order/);
        for (const other of others) expect(view).not.toContain(other);
      }
      room = expire(room);
    }
    const { chain } = chainOn(room);
    expect(onTv(room)).toMatchObject({ authors: added(chain).map(({ author }) => author) });
  });

  test('the TV is told how many links are left, but not what is in them', () => {
    const room = revealing(5);
    const { chain } = chainOn(room);
    for (const link of added(chain).slice(1)) {
      expect(sent(room, null)).not.toContain('sketch' in link ? link.sketch : link.line);
    }
  });

  test('phones wait for the TV to say who was picked', () => {
    const room = pick(until('picking', revealing(4)), 1);
    expect(viewFor(room, player('p0'), 0).phase).toEqual({ name: 'suspense' });
    const shown = markShown(room, room.step, context());
    expect(viewFor(shown, player('p0'), 0).phase).toMatchObject({ name: 'favourite', pick: 1 });
  });
});

describe('the end of the show', () => {
  /** Plays every chain, always picking the first thing the starter can. */
  function playOut(start: Room): Room {
    let room = start;
    while (room.phase.name !== 'winner') {
      room = room.phase.name === 'picking' ? pick(room, 1) : expire(room);
    }
    return room;
  }

  test.each([3, 4, 5, 8])('with %i players, every chain gets a turn and a favourite', (count) => {
    const room = playOut(revealing(count));
    const total = Object.values(scores(room)).reduce((sum, score) => sum + score, 0);
    expect(total).toBe(count * 1000);
  });

  test('equal scores share first place', () => {
    const room = markShown(playOut(revealing(3)), 0, context());
    const view = viewFor(markShown(room, room.step, context()), TV, 0).phase;
    if (view.name !== 'winner') throw new Error(view.name);
    const best = Math.max(...view.standings.map(({ score }) => score));
    for (const { score, rank } of view.standings) expect(rank === 1).toBe(score === best);
  });

  test('ending before the first reveal goes back to the lobby', () => {
    const room = endGame(takeTurns(sketchingWith(4)));
    expect(room.phase).toEqual({ name: 'lobby' });
    expect(room.players).toHaveLength(4);
  });

  test('ending after that goes to the winner, on the scores so far', () => {
    const picked = pick(until('picking', revealing(4)), 2);
    const room = endGame(picked);
    expect(room.phase).toEqual({ name: 'winner' });
    expect(scores(room)).toEqual(scores(picked));
    expect(endGame(revealing(4)).phase).toEqual({ name: 'winner' });
  });

  test('dropping below three players does the same', () => {
    const early = removePlayer(sketchingWith(3), 'p0', context());
    expect(early.phase).toEqual({ name: 'lobby' });
    expect(early.players.map(({ id }) => id)).toEqual(['p1', 'p2']);
    expect(removePlayer(revealing(3), 'p0', context()).phase).toEqual({ name: 'winner' });
  });

  test('playing again keeps the players and the game', () => {
    const room = playAgain(playOut(revealing(3)));
    expect(room).toMatchObject({ game: 'sketch', phase: { name: 'lobby' } });
    expect(room.players).toHaveLength(3);
  });
});
