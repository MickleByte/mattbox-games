import { expect, test } from 'vitest';
import { movesOnAt } from './phase';
import type { Room } from './room';
import { startShow, submitAnswer, waitingFor } from './show';
import { context, expire, lobbyOf, PACK } from './testing';
import { viewFor } from './view';

/** Every state from the first phase to the winner. Everyone answers, and nobody votes. */
function playThrough(lobby: Room): Room[] {
  let room = startShow(lobby, PACK, context());
  const states = [room];
  while (room.phase.name !== 'winner') {
    room = answerNext(room) ?? expire(room);
    states.push(room);
  }
  return states;
}

/** Sends one answer that somebody owes, or returns null if nobody owes any. */
function answerNext(room: Room): Room | null {
  const [id] = waitingFor(room);
  if (!id) return null;
  const { phase } = viewFor(room, { role: 'player', id }, 0);
  if (phase.name !== 'answering' && phase.name !== 'final-answering') return null;
  const owed = phase.name === 'answering' ? phase.yours.find(({ answered }) => !answered) : null;
  const answer = { step: room.step, prompt: owed?.index ?? 0, text: `${id} says hello` };
  return submitAnswer(room, id, answer, context());
}

test('a new room says that it is Bagheads', () => {
  expect(lobbyOf(3).game).toBe('bagheads');
});

test('a room from before there was a choice plays as Bagheads', () => {
  const { game, ...old } = lobbyOf(4);
  const states = playThrough(old);
  expect(states.map(({ phase }) => phase)).toEqual(playThrough(lobbyOf(4)).map((r) => r.phase));
  expect(new Set(states.map(({ phase }) => phase.name))).toEqual(
    new Set([
      'answering',
      'voting',
      'reveal',
      'scoreboard',
      'final-answering',
      'final-voting',
      'final-reveal',
      'winner',
    ]),
  );
});

test('every phase that is held up by players waits for the last of them to be saved', () => {
  const held = playThrough(lobbyOf(4)).filter((room) => waitingFor(room).length > 0);
  expect(new Set(held.map(({ phase }) => phase.name))).toEqual(
    new Set(['answering', 'voting', 'final-answering', 'final-voting']),
  );
  for (const { phase } of held) expect(movesOnAt(phase.name, 1000)).toBeGreaterThan(1000);
});
