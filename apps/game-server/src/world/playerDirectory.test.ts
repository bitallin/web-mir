import { describe, expect, it } from 'vitest';

import { PlayerDirectory, type PlayerPresence } from './playerDirectory';

function presence(playerId: string, roomId: string | null): PlayerPresence {
  return {
    playerId,
    displayName: playerId,
    classId: 'warrior',
    level: 1,
    hp: 10,
    maxHp: 10,
    alive: true,
    connected: roomId !== null,
    roomId,
  };
}

describe('player directory broadcast', () => {
  it('reaches every connected player through the room that hosts them', () => {
    const directory = new PlayerDirectory();
    const delivered: { room: string; playerId: string }[] = [];
    directory.registerRoom('town', {
      deliver: (playerId) => {
        delivered.push({ room: 'town', playerId });
      },
    });
    directory.registerRoom('wilds', {
      deliver: (playerId) => {
        delivered.push({ room: 'wilds', playerId });
      },
    });
    directory.setPresence(presence('alice', 'town'));
    directory.setPresence(presence('bob', 'wilds'));
    // A transferring player stays in the directory without a room.
    directory.setPresence(presence('carol', null));

    const count = directory.broadcast({
      kind: 'notice',
      notice: { kind: 'info', message: 'hello realm' },
    });

    expect(count).toBe(2);
    expect(delivered).toEqual([
      { room: 'town', playerId: 'alice' },
      { room: 'wilds', playerId: 'bob' },
    ]);
  });

  it('does not deliver through a room that has already been unregistered', () => {
    const directory = new PlayerDirectory();
    let delivered = 0;
    directory.registerRoom('town', {
      deliver: () => {
        delivered += 1;
      },
    });
    directory.setPresence(presence('alice', 'town'));
    directory.unregisterRoom('town');

    expect(
      directory.broadcast({
        kind: 'notice',
        notice: { kind: 'info', message: 'hello realm' },
      }),
    ).toBe(0);
    expect(delivered).toBe(0);
  });
});
