import { describe, expect, it } from 'vitest';

import {
  dungeonEnterCommandSchema,
  dungeonLeaveCommandSchema,
  dungeonSnapshotSchema,
  dungeonStatusCommandSchema,
} from './dungeon';
import { sessionTransferSchema } from './realtime';

const base = {
  protocolVersion: 1,
  commandId: '0192f0a0-0000-7000-8000-000000000001',
  clientSequence: 0,
};

describe('dungeon commands', () => {
  it('enters by NPC id and rejects unknown fields', () => {
    expect(dungeonEnterCommandSchema.parse({ ...base, npcId: 'trial_envoy' }).npcId).toBe(
      'trial_envoy',
    );
    expect(dungeonEnterCommandSchema.safeParse({ ...base, npcId: '' }).success).toBe(false);
    expect(
      dungeonEnterCommandSchema.safeParse({ ...base, npcId: 'trial_envoy', mapId: 'x' }).success,
    ).toBe(false);
  });

  it('leaves with only command metadata', () => {
    expect(dungeonLeaveCommandSchema.safeParse(base).success).toBe(true);
    expect(dungeonLeaveCommandSchema.safeParse({ ...base, npcId: 'trial_envoy' }).success).toBe(
      false,
    );
  });

  it('asks for the daily budget behind a gate', () => {
    expect(dungeonStatusCommandSchema.parse({ ...base, npcId: 'trial_envoy' }).npcId).toBe(
      'trial_envoy',
    );
    expect(dungeonStatusCommandSchema.safeParse({ ...base, npcId: '' }).success).toBe(false);
    expect(
      dungeonStatusCommandSchema.safeParse({
        ...base,
        npcId: 'trial_envoy',
        dailyLimit: 3,
      }).success,
    ).toBe(false);
  });
});

describe('dungeon snapshot', () => {
  it('carries the budget and keeps unlimited as zero', () => {
    const snapshot = dungeonSnapshotSchema.parse({
      dungeonMapId: 'ashen_altar',
      dailyLimit: 3,
      used: 1,
      remaining: 2,
      serverTime: 1_000,
    });
    expect(snapshot.remaining).toBe(2);
    expect(
      dungeonSnapshotSchema.safeParse({
        dungeonMapId: 'ashen_altar',
        dailyLimit: 0,
        used: 0,
        remaining: 0,
        serverTime: 1_000,
      }).success,
    ).toBe(true);
    expect(
      dungeonSnapshotSchema.safeParse({
        dungeonMapId: 'ashen_altar',
        dailyLimit: 3,
        used: 1,
        remaining: 3,
        serverTime: 1_000,
      }).success,
    ).toBe(true);
    expect(
      dungeonSnapshotSchema.safeParse({
        dungeonMapId: 'ashen_altar',
        dailyLimit: 3,
        used: 1,
        remaining: -1,
        serverTime: 1_000,
      }).success,
    ).toBe(false);
  });
});

describe('session transfer', () => {
  it('carries an optional dynamic room id', () => {
    const mapOnly = sessionTransferSchema.parse({ mapId: 'ashen_altar', serverTime: 1 });
    expect(mapOnly.roomId).toBeUndefined();
    const instance = sessionTransferSchema.parse({
      mapId: 'ashen_altar',
      roomId: 'dungeon-room-1',
      serverTime: 1,
    });
    expect(instance.roomId).toBe('dungeon-room-1');
    expect(
      sessionTransferSchema.safeParse({ mapId: 'ashen_altar', roomId: '', serverTime: 1 }).success,
    ).toBe(false);
  });
});
