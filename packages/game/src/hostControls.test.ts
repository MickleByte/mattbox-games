import { describe, expect, test } from 'vitest';
import { activePlayers, addPlayer, memberByToken, type Room } from './room';
import {
  endGame,
  hidesVotes,
  playAgain,
  removePlayer,
  skip,
  submitAnswer,
  submitVote,
  waitingFor,
} from './show';
import { authorsOnStage, context, lobbyOf, phaseOf, startedWith } from './testing';
import { viewFor } from './view';

const skipOn = (room: Room) => skip(room, room.step, context());
const names = (room: Room) => activePlayers(room).map(({ id }) => id);

const HAS_NOTHING_TO_DO = ['reveal', 'scoreboard', 'final-reveal'];

/** Every player who can act does. That has to move the show on, unless votes must run full time. */
function act(room: Room): Room {
  if (HAS_NOTHING_TO_DO.includes(room.phase.name)) return skipOn(room);
  const { step } = room;
  let next = room;
  const isStillOn = () => next.step === step;
  for (const { id } of activePlayers(room)) {
    const { phase } = room;
    if (phase.name === 'answering') {
      phase.matchups.forEach(({ authors }, prompt) => {
        if (!authors.includes(id) || !isStillOn()) return;
        next = submitAnswer(next, id, { step, prompt, text: `${id} ${prompt}` }, context());
      });
    } else if (phase.name === 'final-answering' && isStillOn()) {
      next = submitAnswer(next, id, { step, prompt: 0, text: id }, context());
    } else if (phase.name === 'voting' && isStillOn() && !authorsOnStage(room).includes(id)) {
      next = submitVote(next, id, { step, choice: 0 }, context());
    } else if (phase.name === 'final-voting' && isStillOn()) {
      const choice = phase.entries.findIndex(({ author }) => author !== id);
      next = submitVote(next, id, { step, choice }, context());
    }
  }
  if (hidesVotes(room)) {
    expect(next.step).toBe(step);
    return skipOn(next);
  }
  expect(next.step).toBeGreaterThan(step);
  return next;
}

/** Every stage of a whole game, from the first answers to the winner. */
function stagesOf(start: Room): Room[] {
  const stages = [start];
  for (let room = start; room.phase.name !== 'winner'; stages.push(room)) room = act(room);
  return stages;
}

describe('skipping', () => {
  test('gets from the start to the winner', () => {
    let room = startedWith(4);
    const seen = [room.phase.name];
    while (room.phase.name !== 'winner') {
      room = skipOn(room);
      seen.push(room.phase.name);
    }
    expect(seen).toContain('final-answering');
  });

  test('a double tap skips once', () => {
    const room = startedWith(3);
    const once = skipOn(room);
    expect(skip(once, room.step, context())).toBe(once);
  });

  test('does nothing in the lobby or after the end', () => {
    const lobby = lobbyOf(3);
    expect(skipOn(lobby)).toBe(lobby);
    const over = endGame(startedWith(3));
    expect(skipOn(over)).toBe(over);
  });
});

describe('ending the game', () => {
  test('goes to the winner on the scores so far, and can start again', () => {
    const [, , later = startedWith(4)] = stagesOf(startedWith(4)).filter(
      ({ phase }) => phase.name === 'reveal',
    );
    const over = endGame(later);
    expect(over.phase.name).toBe('winner');
    expect(over.players.map(({ score }) => score)).toEqual(later.players.map(({ score }) => score));
    expect(playAgain(over).phase.name).toBe('lobby');
  });

  test('does nothing in the lobby', () => {
    const lobby = lobbyOf(3);
    expect(endGame(lobby)).toBe(lobby);
  });
});

describe('removing a player', () => {
  test('frees their place in the lobby', () => {
    const room = removePlayer(lobbyOf(8), 'p2', context());
    expect(names(room)).not.toContain('p2');
    const seat = { token: 'new', connectionId: 'new', connectedAt: 0 };
    expect(addPlayer(room, { ...seat, id: 'new', name: 'Player 2' }).players).toHaveLength(8);
  });

  test.each([4, 5, 8])('at any stage, the other players of %i can finish the game', (size) => {
    for (const stage of stagesOf(startedWith(size)).slice(0, -1)) {
      for (const { id } of stage.players) {
        let room = removePlayer(stage, id, context());
        expect(names(room)).toHaveLength(size - 1);
        for (let i = 0; room.phase.name !== 'winner'; i++) {
          expect(i).toBeLessThan(60);
          const view = viewFor(room, { role: 'host' }, 0);
          const listed = view.players.map((player) => player.id);
          if (view.phase.name === 'reveal' || view.phase.name === 'final-reveal') {
            for (const { author } of view.phase.answers) expect(listed).toContain(author);
          }
          room = act(room);
        }
        const over = viewFor(room, { role: 'host' }, 0).phase;
        if (over.name !== 'winner') throw new Error('Not over');
        expect(over.standings.map((standing) => standing.id)).not.toContain(id);
        expect(names(playAgain(room))).toHaveLength(size - 1);
        expect(playAgain(room).players).toHaveLength(size - 1);
      }
    }
  });

  test('moves on when they were the only one everybody was waiting for', () => {
    let writing = startedWith(4);
    phaseOf(writing, 'answering').matchups.forEach(({ authors }, prompt) => {
      for (const id of authors.filter((author) => author !== 'p3')) {
        writing = submitAnswer(writing, id, { step: writing.step, prompt, text: 'x' }, context());
      }
    });
    expect(writing.phase.name).toBe('answering');
    expect(removePlayer(writing, 'p3', context()).phase.name).not.toBe('answering');
  });

  test('does not cut short a reveal', () => {
    const reveal = stagesOf(startedWith(5)).find(({ phase }) => phase.name === 'reveal');
    if (!reveal) throw new Error('No reveal');
    expect(removePlayer(reveal, 'p0', context()).step).toBe(reveal.step);
  });

  test('does not give away whether they were on stage, now or later in the round', () => {
    // One player is removed, and everyone who is left votes.
    const outcomes = Array.from({ length: 4 }, (_, i) => `p${i}`).map((id) => {
      let room = stagesOf(startedWith(4)).find(({ phase }) => phase.name === 'voting');
      if (!room) throw new Error('No vote');
      room = removePlayer(room, id, context());
      const seen: unknown[] = [];
      while (room.phase.name === 'voting') {
        const { step } = room;
        for (const voter of waitingFor(room)) {
          room = submitVote(room, voter, { step, choice: 0 }, context());
          const { phase } = viewFor(room, { role: 'host' }, 0);
          seen.push(phase.name === 'voting' && phase.votes);
        }
        expect(room.step).toBe(step);
        room = skipOn(skipOn(room));
      }
      return new Set(seen);
    });
    for (const seen of outcomes) expect(seen).toEqual(new Set([null]));
  });

  test('counts votes again in the next round', () => {
    const voting = stagesOf(startedWith(5)).find(({ phase }) => phase.name === 'voting');
    if (!voting) throw new Error('No vote');
    const later = stagesOf(removePlayer(voting, 'p0', context())).filter(
      ({ phase }) => phase.name === 'voting' && phase.round === 2,
    );
    expect(later.length).toBeGreaterThan(0);
    for (const room of later) {
      expect(viewFor(room, { role: 'host' }, 0).phase).toHaveProperty('votes.needed', 2);
    }
  });

  test('does not change who won', () => {
    const over = endGame(startedWith(4));
    expect(removePlayer(over, 'p0', context())).toBe(over);
  });

  test('ends the game when fewer than three are left', () => {
    expect(removePlayer(startedWith(3), 'p1', context()).phase.name).toBe('winner');
  });

  test('their old seat no longer works', () => {
    const room = removePlayer(startedWith(4), 'p1', context());
    expect(memberByToken(room, 'secret-1')).toBeNull();
    // An older version, after a rollback, only compares this with the text it is sent.
    expect(room.players[1]?.token).toBeNull();
  });

  test('removing them twice changes nothing', () => {
    const room = removePlayer(startedWith(4), 'p1', context());
    expect(removePlayer(room, 'p1', context())).toBe(room);
    expect(removePlayer(room, 'nobody', context())).toBe(room);
  });
});
