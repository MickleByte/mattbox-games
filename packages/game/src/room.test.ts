import { describe, expect, test } from 'vitest';
import { addPlayer, type Room } from './room';
import { lobbyOf, startedWith } from './testing';

const join = (room: Room, name: string) =>
  addPlayer(room, { id: name, token: name, connectionId: name, name });
const reason = (value: string) => expect.objectContaining({ reason: value });

describe('joining', () => {
  test('gives each player their own monster', () => {
    expect(lobbyOf(8).players.map((player) => player.monster)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test('refuses a ninth player', () => {
    expect(() => join(lobbyOf(8), 'Nine')).toThrow(reason('room-full'));
  });

  test.each(['jo', ' JO '])('refuses %j when Jo is already in', (name) => {
    expect(() => join(join(lobbyOf(0), 'Jo'), name)).toThrow(reason('name-taken'));
  });

  test.each(['', ' ', 'A name that is too long'])('refuses the name %j', (name) => {
    expect(() => join(lobbyOf(0), name)).toThrow(reason('name-invalid'));
  });

  test('refuses newcomers once the show has started', () => {
    expect(() => join(startedWith(3), 'Late')).toThrow(reason('in-progress'));
  });
});
