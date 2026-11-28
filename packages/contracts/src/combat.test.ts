import { describe, expect, it } from 'vitest';

import {
  MONSTER_STATE_CODES,
  MONSTER_STATES,
  combatAutoAttackStartSchema,
  combatAutoPotionSchema,
  combatBasicAttackSchema,
  combatEngageSchema,
  combatEventSchema,
  combatPotionUsedSchema,
  combatProfileSchema,
  combatTargetChangedSchema,
  monsterStateKindFromCode,
  skillCastSchema,
} from './combat';
import { skillEffectSchema } from './content';

const commandId = '0190f2b4-7c1e-7a3c-9f2e-1b2c3d4e5f60';

describe('combat commands', () => {
  it('accepts a basic attack with an intent-only body', () => {
    const parsed = combatBasicAttackSchema.parse({
      protocolVersion: 1,
      commandId,
      clientSequence: 12,
      targetId: 'wilds_slime_1',
    });
    expect(parsed.targetId).toBe('wilds_slime_1');
  });

  it('rejects forged damage fields and malformed targets', () => {
    expect(
      combatBasicAttackSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: 0,
        targetId: 'wilds_slime_1',
        damage: 999,
      }).success,
    ).toBe(false);
    expect(
      combatBasicAttackSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: -1,
        targetId: 'wilds_slime_1',
      }).success,
    ).toBe(false);
    expect(
      combatBasicAttackSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: 0,
        targetId: '../../etc/passwd',
      }).success,
    ).toBe(false);
  });

  it('accepts skill casts and rejects unknown skill ids', () => {
    expect(
      skillCastSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: 1,
        skillId: 'warrior_heavy_strike',
        targetId: 'wilds_slime_1',
      }).success,
    ).toBe(true);
    expect(
      skillCastSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: 1,
        skillId: 'Fire Ball',
        targetId: 'wilds_slime_1',
      }).success,
    ).toBe(false);
  });
});

describe('skill effects', () => {
  it('accepts damage-over-time and shield handlers', () => {
    expect(
      skillEffectSchema.safeParse({
        kind: 'dot',
        multiplier: 0.6,
        flatDamage: 2,
        tickIntervalMs: 1_000,
        durationMs: 6_000,
      }).success,
    ).toBe(true);
    expect(
      skillEffectSchema.safeParse({
        kind: 'shield',
        baseAmount: 40,
        amountPerLevel: 6,
        durationMs: 8_000,
      }).success,
    ).toBe(true);
  });

  it('rejects a tick interval below the server minimum', () => {
    expect(
      skillEffectSchema.safeParse({
        kind: 'dot',
        multiplier: 0.6,
        flatDamage: 2,
        tickIntervalMs: 100,
        durationMs: 6_000,
      }).success,
    ).toBe(false);
  });
});

describe('combat events', () => {
  it('validates every event variant', () => {
    const base = { eventId: commandId, serverTime: 1_000 };
    const events = [
      {
        ...base,
        kind: 'attack',
        sourceId: 'player-1',
        sourceType: 'player',
        targetId: 'wilds_slime_1',
        targetType: 'monster',
        skillId: 'warrior_heavy_strike',
      },
      {
        ...base,
        kind: 'hit',
        sourceId: 'player-1',
        sourceType: 'player',
        targetId: 'wilds_slime_1',
        targetType: 'monster',
        damage: 12,
        critical: true,
        targetHp: 38,
        targetMaxHp: 50,
      },
      {
        ...base,
        kind: 'miss',
        sourceId: 'wilds_slime_1',
        sourceType: 'monster',
        targetId: 'player-1',
        targetType: 'player',
      },
      {
        ...base,
        kind: 'miss',
        sourceId: 'player-1',
        sourceType: 'player',
        targetId: 'wilds_slime_1',
        targetType: 'monster',
        skillId: 'mage_fireball',
      },
      {
        ...base,
        kind: 'hit',
        sourceId: 'player-1',
        sourceType: 'player',
        targetId: 'player-2',
        targetType: 'player',
        damage: 12,
        critical: false,
        targetHp: 108,
        targetMaxHp: 120,
        skillId: 'taoist_poison',
        absorbed: 4,
        periodic: true,
      },
      {
        ...base,
        kind: 'heal',
        sourceId: 'player-1',
        targetId: 'player-1',
        amount: 30,
        targetHp: 90,
        targetMaxHp: 95,
      },
      {
        ...base,
        kind: 'shield',
        sourceId: 'player-1',
        targetId: 'player-1',
        amount: 64,
        expiresInMs: 8_000,
      },
      {
        ...base,
        kind: 'death',
        entityId: 'wilds_slime_1',
        entityType: 'monster',
        killerId: 'player-1',
      },
      {
        ...base,
        kind: 'death',
        entityId: 'player-2',
        entityType: 'player',
        killerId: 'player-1',
        reviveInMs: 3_000,
      },
      {
        ...base,
        kind: 'spawn',
        entityId: 'wilds_slime_1',
        entityType: 'monster',
        templateId: 'wild_slime',
        displayName: '野地史莱姆',
        x: 20_500,
        y: 10_500,
        hp: 50,
        maxHp: 50,
      },
      {
        ...base,
        kind: 'respawn',
        entityId: 'player-1',
        entityType: 'player',
        x: 2_500,
        y: 16_500,
        hp: 120,
        maxHp: 120,
        mp: 30,
        maxMp: 30,
      },
      {
        ...base,
        kind: 'telegraph',
        sourceId: 'wilds_alpha_1',
        sourceType: 'monster',
        targetId: 'player-1',
        targetType: 'player',
        x: 26_500,
        y: 6_500,
        radiusTiles: 1.5,
        impactInMs: 900,
      },
      {
        ...base,
        kind: 'enrage',
        entityId: 'ruins_colossus_1',
        entityType: 'monster',
        hp: 2_600,
        maxHp: 5_200,
      },
    ];

    for (const event of events) {
      expect(combatEventSchema.safeParse(event).success).toBe(true);
    }
  });

  it('carries the auto-potion preference on engage and start', () => {
    expect(
      combatEngageSchema.parse({
        protocolVersion: 1,
        commandId,
        clientSequence: 3,
        targetId: 'wilds_slime_1',
        autoPotion: false,
      }).autoPotion,
    ).toBe(false);
    expect(
      combatAutoAttackStartSchema.parse({
        protocolVersion: 1,
        commandId,
        clientSequence: 4,
        autoPotion: true,
      }).autoPotion,
    ).toBe(true);
    expect(
      combatEngageSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: 3,
        targetId: 'wilds_slime_1',
        potionThreshold: 500,
      }).success,
    ).toBe(false);
  });

  it('round-trips an auto-potion toggle command', () => {
    const parsed = combatAutoPotionSchema.parse({
      protocolVersion: 1,
      commandId,
      clientSequence: 7,
      enabled: false,
    });
    expect(parsed.enabled).toBe(false);
    expect(
      combatAutoPotionSchema.safeParse({
        protocolVersion: 1,
        commandId,
        clientSequence: 7,
        enabled: 'no',
      }).success,
    ).toBe(false);
  });

  it('round-trips the potion-used feedback event', () => {
    const parsed = combatPotionUsedSchema.parse({
      itemId: '0190f2b4-7c1e-7a3c-9f2e-1b2c3d4e5f60',
      templateId: 'small_hp_potion',
      name: '金创药',
      healedHp: 40,
      healedMp: 0,
      hp: 88,
      maxHp: 120,
      mp: 30,
      maxMp: 30,
      serverTime: 1_700_000_000_000,
    });
    expect(parsed.name).toBe('金创药');
    expect(parsed.healedHp).toBe(40);
    expect(combatPotionUsedSchema.safeParse({ ...parsed, healedHp: -1 }).success).toBe(false);
  });

  it('rejects a hit event without a positive damage value', () => {
    expect(
      combatEventSchema.safeParse({
        eventId: commandId,
        serverTime: 1,
        kind: 'hit',
        sourceId: 'player-1',
        sourceType: 'player',
        targetId: 'wilds_slime_1',
        targetType: 'monster',
        damage: 0,
        critical: false,
        targetHp: 50,
        targetMaxHp: 50,
      }).success,
    ).toBe(false);
  });

  it('rejects an enrage event aimed at a player or carrying a forged max hp', () => {
    const base = {
      eventId: commandId,
      serverTime: 1,
      kind: 'enrage',
      entityId: 'ruins_colossus_1',
      entityType: 'monster',
      hp: 2_600,
      maxHp: 5_200,
    };
    expect(combatEventSchema.safeParse(base).success).toBe(true);
    expect(combatEventSchema.safeParse({ ...base, entityType: 'player' }).success).toBe(false);
    expect(combatEventSchema.safeParse({ ...base, maxHp: 0 }).success).toBe(false);
    expect(combatEventSchema.safeParse({ ...base, hp: -1 }).success).toBe(false);
  });

  it('rejects a telegraph without a dodge radius or impact delay', () => {
    const base = {
      eventId: commandId,
      serverTime: 1,
      kind: 'telegraph',
      sourceId: 'wilds_alpha_1',
      sourceType: 'monster',
      targetId: 'player-1',
      targetType: 'player',
      x: 26_500,
      y: 6_500,
    };
    expect(combatEventSchema.safeParse({ ...base, radiusTiles: 1.5, impactInMs: 0 }).success).toBe(
      false,
    );
    expect(combatEventSchema.safeParse({ ...base, impactInMs: 900 }).success).toBe(false);
  });
});

describe('combat target changes', () => {
  it('optionally carries the authoritative approach path', () => {
    const base = {
      targetId: 'wilds_slime_1',
      autoAttack: true,
      reason: 'approaching',
      attackIntervalMs: 900,
      nextAttackAt: 0,
      serverTime: 1,
    };
    expect(combatTargetChangedSchema.safeParse(base).success).toBe(true);
    const withPath = {
      ...base,
      path: [
        { x: 3, y: 2 },
        { x: 4, y: 2 },
      ],
      startX: 2_500,
      startY: 2_500,
      speedUnitsPerSecond: 4_000,
    };
    expect(combatTargetChangedSchema.safeParse(withPath).success).toBe(true);
    expect(
      combatTargetChangedSchema.safeParse({ ...withPath, path: [{ x: -1, y: 0 }] }).success,
    ).toBe(false);
    expect(
      combatTargetChangedSchema.safeParse({ ...withPath, speedUnitsPerSecond: 0 }).success,
    ).toBe(false);
  });
});

describe('combat profile and monster states', () => {
  it('parses a server-built profile', () => {
    const profile = combatProfileSchema.parse({
      characterId: '0190f2b4-7c1e-7a3c-9f2e-1b2c3d4e5f60',
      classId: 'warrior',
      level: 1,
      attack: 12,
      defense: 8,
      attackIntervalMs: 900,
      attackRangeTiles: 1.4,
      pvpEnabled: true,
      reviveMs: 3_000,
      hp: 120,
      maxHp: 120,
      mp: 30,
      maxMp: 30,
      autoCombat: true,
      autoPotion: { hpBelowPermille: 400, mpBelowPermille: 250, cooldownMs: 2_000 },
      skills: [
        {
          id: 'warrior_heavy_strike',
          name: '重击',
          description: '蓄力劈砍',
          mpCost: 6,
          cooldownMs: 5_000,
          rangeTiles: 1.6,
          target: 'enemy',
          hotkey: '1',
          cooldownRemainingMs: 0,
        },
      ],
    });
    expect(profile.skills).toHaveLength(1);
    expect(profile.pvpEnabled).toBe(true);
    expect(profile.reviveMs).toBe(3_000);
    expect(profile.autoCombat).toBe(true);
    expect(profile.autoPotion?.hpBelowPermille).toBe(400);
  });

  it('rejects an out-of-range auto-potion rule', () => {
    expect(
      combatProfileSchema.safeParse({
        characterId: '0190f2b4-7c1e-7a3c-9f2e-1b2c3d4e5f60',
        classId: 'warrior',
        level: 1,
        attack: 12,
        defense: 8,
        attackIntervalMs: 900,
        attackRangeTiles: 1.4,
        pvpEnabled: true,
        reviveMs: 3_000,
        hp: 120,
        maxHp: 120,
        mp: 30,
        maxMp: 30,
        autoPotion: { hpBelowPermille: 0, mpBelowPermille: 0, cooldownMs: 2_000 },
        skills: [],
      }).success,
    ).toBe(false);
  });

  it('requires the server-decided pvp rule in a profile', () => {
    expect(
      combatProfileSchema.safeParse({
        characterId: '0190f2b4-7c1e-7a3c-9f2e-1b2c3d4e5f60',
        classId: 'warrior',
        level: 1,
        attack: 12,
        defense: 8,
        attackIntervalMs: 900,
        attackRangeTiles: 1.4,
        hp: 120,
        maxHp: 120,
        mp: 30,
        maxMp: 30,
        skills: [],
      }).success,
    ).toBe(false);
  });

  it('round-trips every monster state code', () => {
    for (const state of MONSTER_STATES) {
      expect(monsterStateKindFromCode(MONSTER_STATE_CODES[state])).toBe(state);
    }
    expect(monsterStateKindFromCode(99)).toBe('idle');
  });
});
