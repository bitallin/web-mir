import { describe, expect, it } from 'vitest';

import {
  chatMessageSchema,
  chatSendSchema,
  commandAckSchema,
  commandRejectedSchema,
  DEFAULT_PATCH_RATE_MS,
  DEFAULT_TICK_HZ,
  FACING,
  facingFromDelta,
  moveStopCommandSchema,
  moveToCommandSchema,
  worldJoinOptionsSchema,
} from './realtime';

const validMove = {
  protocolVersion: 1,
  commandId: '0192f0a0-0000-7000-8000-000000000001',
  clientSequence: 7,
  targetTileX: 15,
  targetTileY: 10,
};

describe('moveToCommandSchema', () => {
  it('accepts an intent-only command', () => {
    const parsed = moveToCommandSchema.parse(validMove);
    expect(parsed.targetTileX).toBe(15);
  });

  it('rejects client-supplied final positions', () => {
    expect(moveToCommandSchema.safeParse({ ...validMove, x: 12_000, y: 12_000 }).success).toBe(
      false,
    );
    expect(
      moveToCommandSchema.safeParse({ ...validMove, targetX: 12_000, targetY: 12_000 }).success,
    ).toBe(false);
  });

  it('rejects malformed identifiers and out-of-range targets', () => {
    expect(moveToCommandSchema.safeParse({ ...validMove, commandId: 'nope' }).success).toBe(false);
    expect(moveToCommandSchema.safeParse({ ...validMove, targetTileX: -1 }).success).toBe(false);
    expect(moveToCommandSchema.safeParse({ ...validMove, targetTileY: 1.5 }).success).toBe(false);
    expect(
      moveToCommandSchema.safeParse({ ...validMove, clientSequence: Number.MAX_SAFE_INTEGER })
        .success,
    ).toBe(false);
  });
});

describe('worldJoinOptionsSchema', () => {
  const ticket = 'A'.repeat(43);

  it('accepts the protocol version and an opaque ticket', () => {
    const parsed = worldJoinOptionsSchema.parse({ protocolVersion: 1, ticket });
    expect(parsed.ticket).toBe(ticket);
  });

  it('rejects self-reported identity fields such as account or character ids', () => {
    for (const extra of [
      { accountId: '0192f0a0-0000-7000-8000-000000000001' },
      { characterId: '0192f0a0-0000-7000-8000-000000000002' },
      { displayName: 'Alice' },
      { playerKey: '8f1d2c4a-9b3e-4f00-9a11-123456789abc' },
    ]) {
      expect(
        worldJoinOptionsSchema.safeParse({ protocolVersion: 1, ticket, ...extra }).success,
      ).toBe(false);
    }
  });

  it('rejects blank, oversized and non-URL-safe tickets', () => {
    for (const badTicket of ['', 'short', ticket + 'A'.repeat(600), `${ticket}!`]) {
      expect(
        worldJoinOptionsSchema.safeParse({ protocolVersion: 1, ticket: badTicket }).success,
      ).toBe(false);
    }
  });
});

describe('server command messages', () => {
  it('accepts an acknowledgement containing the authoritative path', () => {
    const parsed = commandAckSchema.parse({
      commandId: validMove.commandId,
      clientSequence: 7,
      serverTime: 1_763_000_000_000,
      deduplicated: false,
      path: [
        { x: 15, y: 11 },
        { x: 15, y: 12 },
      ],
      speedUnitsPerSecond: 4_000,
      startX: 15_500,
      startY: 10_500,
    });

    expect(parsed.path).toHaveLength(2);
  });

  it('accepts a rejection without ids and rejects unknown codes', () => {
    expect(
      commandRejectedSchema.parse({
        code: 'INVALID_PAYLOAD',
        message: '消息格式不合法',
        serverTime: 1,
      }).code,
    ).toBe('INVALID_PAYLOAD');

    expect(
      commandRejectedSchema.safeParse({
        code: 'WHATEVER',
        message: 'x',
        serverTime: 1,
      }).success,
    ).toBe(false);
  });
});

describe('simulation defaults', () => {
  it('uses 20Hz simulation and a 20Hz patch rate', () => {
    expect(DEFAULT_TICK_HZ).toBe(20);
    expect(DEFAULT_PATCH_RATE_MS).toBe(50);
  });
});

describe('facing', () => {
  it('keeps the four legacy values and appends diagonals', () => {
    expect(FACING.north).toBe(0);
    expect(FACING.east).toBe(1);
    expect(FACING.south).toBe(2);
    expect(FACING.west).toBe(3);
    expect(FACING.northEast).toBe(4);
    expect(FACING.northWest).toBe(7);
  });

  it('derives cardinal and diagonal facing from a movement delta', () => {
    expect(facingFromDelta(5, 0)).toBe(FACING.east);
    expect(facingFromDelta(-5, 0)).toBe(FACING.west);
    expect(facingFromDelta(0, -5)).toBe(FACING.north);
    expect(facingFromDelta(0, 5)).toBe(FACING.south);
    expect(facingFromDelta(3, -3)).toBe(FACING.northEast);
    expect(facingFromDelta(3, 3)).toBe(FACING.southEast);
    expect(facingFromDelta(-3, 3)).toBe(FACING.southWest);
    expect(facingFromDelta(-3, -3)).toBe(FACING.northWest);
  });
});

describe('moveStopCommandSchema', () => {
  it('accepts an intent-only stop command', () => {
    const parsed = moveStopCommandSchema.parse({
      protocolVersion: 1,
      commandId: '0192f0a0-0000-7000-8000-000000000001',
      clientSequence: 8,
    });
    expect(parsed.clientSequence).toBe(8);
  });

  it('rejects client-supplied positions', () => {
    expect(
      moveStopCommandSchema.safeParse({
        protocolVersion: 1,
        commandId: '0192f0a0-0000-7000-8000-000000000001',
        clientSequence: 8,
        x: 4_000,
      }).success,
    ).toBe(false);
  });
});

describe('chat channels', () => {
  const base = {
    protocolVersion: 1,
    clientMessageId: '0192f0a0-0000-7000-8000-000000000002',
    message: 'hello',
  };

  it('defaults a chat send without a channel to map chat', () => {
    expect(chatSendSchema.parse(base).channel).toBe('map');
  });

  it('accepts world and party channels and rejects unknown channels', () => {
    expect(chatSendSchema.parse({ ...base, channel: 'world' }).channel).toBe('world');
    expect(chatSendSchema.parse({ ...base, channel: 'party' }).channel).toBe('party');
    expect(chatSendSchema.safeParse({ ...base, channel: 'trade' }).success).toBe(false);
  });

  it('validates delivered messages on every channel', () => {
    const delivered = {
      messageId: '0192f0a0-0000-7000-8000-000000000003',
      playerId: '0192f0a0-0000-7000-8000-000000000004',
      displayName: 'Guardian',
      message: 'hello',
      serverTime: 10,
    };
    expect(chatMessageSchema.parse({ ...delivered, channel: 'map' }).channel).toBe('map');
    expect(chatMessageSchema.parse({ ...delivered, channel: 'world' }).channel).toBe('world');
    expect(chatMessageSchema.parse({ ...delivered, channel: 'party' }).channel).toBe('party');
    expect(chatMessageSchema.parse({ ...delivered, channel: 'whisper' }).channel).toBe('whisper');
    expect(chatMessageSchema.safeParse({ ...delivered, channel: 'trade' }).success).toBe(false);
  });

  it('requires a target for whispers and forbids one elsewhere', () => {
    const targetPlayerId = '0192f0a0-0000-7000-8000-000000000005';
    expect(chatSendSchema.safeParse({ ...base, channel: 'whisper' }).success).toBe(false);
    expect(
      chatSendSchema.parse({ ...base, channel: 'whisper', targetPlayerId }).targetPlayerId,
    ).toBe(targetPlayerId);
    expect(chatSendSchema.safeParse({ ...base, channel: 'party', targetPlayerId }).success).toBe(
      false,
    );
    expect(chatSendSchema.safeParse({ ...base, channel: 'world', targetPlayerId }).success).toBe(
      false,
    );
  });

  it('keeps whisper targets on delivered messages', () => {
    const delivered = chatMessageSchema.parse({
      messageId: '0192f0a0-0000-7000-8000-000000000006',
      playerId: '0192f0a0-0000-7000-8000-000000000007',
      displayName: 'Sender',
      message: 'psst',
      channel: 'whisper',
      targetPlayerId: '0192f0a0-0000-7000-8000-000000000008',
      targetDisplayName: 'Recipient',
      serverTime: 10,
    });
    expect(delivered.targetDisplayName).toBe('Recipient');
  });
});
