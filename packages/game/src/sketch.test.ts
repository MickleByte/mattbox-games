import { describe, expect, test } from 'vitest';
import { type Chain, turnsIn } from './chain';
import { movesOnAt } from './phase';
import type { Room } from './room';
import { RULES } from './rules';
import {
  removePlayer,
  skip,
  submitAnswer,
  submitSketch,
  submitVote,
  timeUp,
  waitingFor,
} from './show';
import {
  context,
  expire,
  PACK,
  phaseOf,
  sketchingWith,
  startedWith,
  takeTurn,
  takeTurns,
} from './testing';
import { viewFor } from './view';

const player = (id: string) => ({ role: 'player', id }) as const;
const seenBy = (room: Room, id: string) => viewFor(room, player(id), 0).phase;
const chainsIn = ({ phase }: Room): Chain[] => ('chains' in phase ? phase.chains : []);
const everyone = (room: Room) => room.players.map(({ id }) => id);
/** The chain that a player has now. */
const heldBy = (room: Room, id: string) => {
  const { turn } = room.phase as { turn: number };
  return chainsIn(room).find(({ order }) => order[turn] === id) as Chain;
};
const played = (room: Room, turns: number) =>
  Array.from({ length: turns }).reduce<Room>((next) => takeTurns(next), room);

describe('taking turns', () => {
  test.each([
    [3, ['sketching', 'captioning', 'sketching']],
    [4, ['sketching', 'captioning', 'sketching', 'captioning']],
    [5, ['sketching', 'captioning', 'sketching', 'captioning', 'sketching']],
    [8, ['sketching', 'captioning', 'sketching', 'captioning', 'sketching']],
  ])('%i players sketch and write in turn', (count, expected) => {
    let room = sketchingWith(count);
    const seen: string[] = [];
    while (room.phase.name === 'sketching' || room.phase.name === 'captioning') {
      seen.push(room.phase.name);
      expect(waitingFor(room).sort()).toEqual(everyone(room));
      room = takeTurns(room);
    }
    expect(seen).toEqual(expected);
  });

  test('starting prompts are not dealt again until they run out', () => {
    const { usedPrompts, ...room } = sketchingWith(4);
    expect(new Set(usedPrompts)).toEqual(new Set(chainsIn(sketchingWith(4)).map((c) => c.prompt)));
    expect(PACK.normal).toEqual(expect.arrayContaining(usedPrompts));
    expect(room.players.every(({ score }) => score === 0)).toBe(true);
  });

  test('sketches get longer than lines', () => {
    const room = sketchingWith(3);
    expect(phaseOf(room, 'sketching').deadline).toBe(75_000);
    expect(phaseOf(takeTurns(room), 'captioning').deadline).toBe(40_000);
  });

  test('time is up a moment after the deadline, so that the last sketch or line can be saved', () => {
    const sketching = sketchingWith(3);
    for (const room of [sketching, takeTurns(sketching)]) {
      const { name, deadline } = room.phase as { name: Room['phase']['name']; deadline: number };
      expect(movesOnAt(name, deadline)).toBe(deadline + RULES.settleMs);
      expect(timeUp(room, room.step, context(deadline))).toBe(room);
      const later = timeUp(room, room.step, context(deadline + RULES.settleMs));
      expect(later.step).toBe(room.step + 1);
    }
  });

  test('a turn ends when the last player is done', () => {
    let room = sketchingWith(3);
    room = takeTurn(takeTurn(room, 'p0'), 'p1');
    expect(room.phase.name).toBe('sketching');
    expect(waitingFor(room)).toEqual(['p2']);
    expect(takeTurn(room, 'p2').phase.name).toBe('captioning');
  });

  test('only the first one counts', () => {
    const room = takeTurn(sketchingWith(3), 'p0');
    const again = { step: room.step, drawing: 'another' };
    expect(submitSketch(room, 'p0', again, context())).toBe(room);
  });

  test.each([
    ['', 'answer-invalid'],
    ['x'.repeat(46), 'answer-invalid'],
  ])('refuses the line %j', (text, reason) => {
    const room = takeTurns(sketchingWith(3));
    const answer = { step: room.step, prompt: 0, text };
    expect(() => submitAnswer(room, 'p0', answer, context())).toThrow(
      expect.objectContaining({ reason }),
    );
  });

  test('refuses anything for another turn, or of the wrong kind', () => {
    const room = sketchingWith(3);
    const tooLate = expect.objectContaining({ reason: 'too-late' });
    const { step } = room;
    const line = { step, prompt: 0, text: 'Hello' };
    expect(() => submitAnswer(room, 'p0', line, context())).toThrow(tooLate);
    expect(() => submitVote(room, 'p0', { step, choice: 0 }, context())).toThrow(tooLate);
    const next = takeTurns(room);
    expect(() => submitSketch(next, 'p0', { step, drawing: 'd' }, context())).toThrow(tooLate);
    const now = { step: next.step, drawing: 'd' };
    expect(() => submitSketch(next, 'p0', now, context())).toThrow(tooLate);
  });

  test('Bagheads takes no sketches', () => {
    const room = startedWith(3);
    const sketch = { step: room.step, drawing: 'd' };
    expect(() => submitSketch(room, 'p0', sketch, context())).toThrow(
      expect.objectContaining({ reason: 'bad-message' }),
    );
  });
});

describe('missed turns', () => {
  test('with no line, the next player sketches the one before it', () => {
    const captioning = takeTurns(sketchingWith(5));
    const room = takeTurns(captioning, { except: ['p0'] });
    const next = chainsIn(room).find(({ order }) => order[1] === 'p0') as Chain;
    expect(seenBy(room, next.order[2] as string)).toMatchObject({
      yours: { line: next.prompt, sent: false },
    });
  });

  test('with no sketch in the chain, there is nothing to write about', () => {
    const room = takeTurns(sketchingWith(5), { except: ['p0'] });
    const idle = chainsIn(room).find(({ order }) => order[0] === 'p0')?.order[1] as string;
    expect(seenBy(room, idle)).toMatchObject({ name: 'captioning', yours: null });
    expect(waitingFor(room)).not.toContain(idle);
    expect(() => takeTurn(room, idle)).toThrow(expect.objectContaining({ reason: 'bad-message' }));
    // The chain picks up again from its prompt.
    const later = takeTurns(room);
    const chain = chainsIn(later).find(({ order }) => order[0] === 'p0') as Chain;
    expect(seenBy(later, chain.order[2] as string)).toMatchObject({
      yours: { line: chain.prompt },
    });
  });

  test('with a newer sketch missing, the next player gets the older one', () => {
    let room = played(sketchingWith(5), 2);
    const missed = heldBy(room, 'p0');
    room = takeTurns(room, { except: ['p0'] });
    expect(seenBy(room, missed.order[3] as string)).toMatchObject({
      yours: { sketch: `sketch-${missed.order[0]}-0` },
    });
  });

  test('when nobody sketches at all, nobody has to write', () => {
    const room = expire(sketchingWith(5));
    expect(room.phase).toMatchObject({ name: 'sketching', turn: 2 });
  });

  test('a show where nobody does anything still ends', () => {
    let room = sketchingWith(5);
    while (room.phase.name !== 'winner') room = expire(room);
    expect(room.players.every(({ score }) => score === 0)).toBe(true);
  });

  test('the host can skip a turn', () => {
    const room = takeTurn(sketchingWith(3), 'p0');
    expect(skip(room, room.step, context()).phase.name).toBe('captioning');
  });
});

describe('removing a player', () => {
  test.each([0, 1, 2, 3, 4])('at turn %i, the show does not wait for them', (turn) => {
    let room = played(sketchingWith(6), turn);
    expect(waitingFor(room)).toContain('p0');
    room = removePlayer(room, 'p0', context());
    expect(waitingFor(room)).not.toContain('p0');
    while (room.phase.name === 'sketching' || room.phase.name === 'captioning') {
      expect(waitingFor(room)).not.toContain('p0');
      const { step } = room;
      room = waitingFor(room).reduce(takeTurn, room);
      expect(room.step).toBe(step + 1);
    }
  });

  test('moves on if they were the last one', () => {
    const room = ['p1', 'p2', 'p3'].reduce(takeTurn, sketchingWith(4));
    expect(removePlayer(room, 'p0', context()).phase.name).toBe('captioning');
  });

  test('keeps what they had already sent', () => {
    let room = takeTurn(sketchingWith(4), 'p0');
    room = takeTurns(removePlayer(room, 'p0', context()));
    const next = chainsIn(room).find(({ order }) => order[0] === 'p0')?.order[1] as string;
    expect(seenBy(room, next)).toMatchObject({ yours: { sketch: 'sketch-p0-0' } });
  });
});

describe('what each screen is sent', () => {
  test('a phone gets the one thing it has to work from, and the TV gets none', () => {
    let room = sketchingWith(6);
    while (room.phase.name === 'sketching' || room.phase.name === 'captioning') {
      const { turn } = room.phase;
      for (const id of everyone(room)) {
        const { prompt, links } = heldBy(room, id);
        const before = links[turn - 1];
        const from =
          before && 'sketch' in before
            ? { sketch: before.sketch }
            : { line: before ? before.line : prompt };
        const view = seenBy(room, id);
        expect(view).toEqual({
          name: room.phase.name,
          turn: turn + 1,
          of: turnsIn(chainsIn(room)),
          finished: { in: 0, of: 6 },
          yours: { ...from, sent: false },
          remainingMs: expect.any(Number),
          movesOnInMs: expect.any(Number),
        });
      }
      expect(viewFor(room, { role: 'host' }, 0).phase).toMatchObject({ yours: null });
      room = takeTurns(room);
    }
  });

  test('a phone never hears about anyone else’s chain, or who made its own', () => {
    let room = takeTurns(sketchingWith(6));
    // Names that say who made them would hide a leak, because everyone's ID is in the view.
    const secret = (chain: Chain, i: number): Chain => ({
      ...chain,
      prompt: `prompt-${i}`,
      links: chain.links.map((link) => link && { ...link, sketch: `drawing-${i}` }),
    });
    const phase = phaseOf(room, 'captioning');
    room = { ...room, phase: { ...phase, chains: phase.chains.map(secret) } };
    for (const id of everyone(room)) {
      const mine = chainsIn(room).findIndex(({ order }) => order[1] === id);
      const sent = JSON.stringify(viewFor(room, player(id), 0));
      expect(sent.match(/(prompt|drawing)-\d/g)).toEqual([`drawing-${mine}`]);
      expect(sent).not.toMatch(/author|order/);
    }
  });

  test('everyone sees how many are done, and nobody sees who', () => {
    // With three players, knowing who missed a turn tells the others who made what they get next.
    let room = takeTurns(sketchingWith(3), { except: ['p0'] });
    const counts: unknown[] = [];
    const check = () => {
      const tv = viewFor(room, { role: 'host' }, 0).phase;
      const phones = everyone(room).map((id) => seenBy(room, id));
      const { finished } = tv as { finished: unknown };
      for (const phone of phones) expect(phone).toMatchObject({ finished });
      expect(JSON.stringify([tv, ...phones])).not.toMatch(/"p\d"/);
      counts.push(finished);
    };
    // Whoever has the chain that p0 missed has nothing to do, and nobody hears about it.
    check();
    const [first = '', last = ''] = waitingFor(room);
    room = takeTurn(room, first);
    expect(seenBy(room, first)).toMatchObject({ yours: { sent: true } });
    check();
    room = takeTurn(room, last);
    check();
    expect(counts).toEqual([
      { in: 0, of: 3 },
      { in: 1, of: 3 },
      { in: 0, of: 3 },
    ]);
  });

  test.each([
    ['had sent something', 'p1'],
    ['had not', 'p2'],
  ])('removing a player does not show that they %s', (_, removed) => {
    const room = takeTurn(takeTurn(sketchingWith(4), 'p0'), 'p1');
    const finished = { in: 2, of: 4 };
    expect(seenBy(room, 'p0')).toMatchObject({ finished });
    const without = removePlayer(room, removed, context());
    expect(seenBy(without, 'p0')).toMatchObject({ finished });
    expect(viewFor(without, { role: 'host' }, 0).phase).toMatchObject({ finished });
  });
});
