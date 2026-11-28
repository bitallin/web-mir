import type { AutoCombatRule, CharacterClass } from '@web-legend/contracts';
import { BASE_CONTENT_BUNDLE } from '@web-legend/content-schema/base';
import { describe, expect, it } from 'vitest';

import { selectAutoCombatAction, type AutoCombatSituation } from './autoCombat';

const RULE: AutoCombatRule =
  BASE_CONTENT_BUNDLE.rules?.autoCombat ??
  (() => {
    throw new Error('baseline content must ship rules.autoCombat');
  })();
const SKILLS = BASE_CONTENT_BUNDLE.skills;

type SituationOverrides = Partial<Omit<AutoCombatSituation, 'classId'>>;

function situation(
  classId: CharacterClass,
  overrides: SituationOverrides = {},
): AutoCombatSituation {
  return {
    classId,
    level: 1,
    hp: 100,
    maxHp: 100,
    mp: 100,
    maxMp: 100,
    shieldActive: false,
    cooldowns: new Map<string, number>(),
    now: 1_000,
    targetDistanceTiles: 1,
    activeTargetDots: new Set<string>(),
    ...overrides,
  };
}

function chosen(situationValue: AutoCombatSituation, rule: AutoCombatRule | null = RULE) {
  const action = selectAutoCombatAction(situationValue, SKILLS, rule ?? undefined);
  return action.kind === 'skill' ? { id: action.skill.id, target: action.target } : { id: 'basic' };
}

describe('auto-combat skill selection', () => {
  it('stays on basic attacks when the release has no autoCombat rule', () => {
    expect(chosen(situation('mage', { targetDistanceTiles: 4 }), null)).toEqual({
      id: 'basic',
    });
  });

  it('opens with the newest direct-damage skill in range', () => {
    expect(chosen(situation('mage', { level: 10, targetDistanceTiles: 5 }))).toEqual({
      id: 'mage_meteor',
      target: 'enemy',
    });
  });

  it('falls back to the cheaper skill when the mana reserve blocks the ultimate', () => {
    // 100 max MP, 10% reserve = 10; meteor needs 26 + 10, fireball 10 + 10.
    const state = situation('mage', { level: 10, targetDistanceTiles: 5, mp: 20 });
    expect(chosen(state)).toEqual({ id: 'mage_fireball', target: 'enemy' });
  });

  it('does not spend below the mana reserve', () => {
    const state = situation('mage', { level: 10, targetDistanceTiles: 5, mp: 12 });
    expect(chosen(state)).toEqual({ id: 'basic' });
  });

  it('skips an offensive skill whose range does not reach the target', () => {
    expect(chosen(situation('warrior', { targetDistanceTiles: 3 }))).toEqual({ id: 'basic' });
    expect(chosen(situation('warrior', { targetDistanceTiles: 1 }))).toEqual({
      id: 'warrior_heavy_strike',
      target: 'enemy',
    });
  });

  it('respects cooldowns', () => {
    const state = situation('warrior', { cooldowns: new Map([['warrior_heavy_strike', 2_000]]) });
    expect(chosen(state)).toEqual({ id: 'basic' });
  });

  it('heals before attacking when below the heal threshold', () => {
    const state = situation('taoist', { level: 5, hp: 40, maxHp: 100, mp: 60, maxMp: 60 });
    expect(chosen(state)).toEqual({ id: 'taoist_heal', target: 'self' });
  });

  it('does not heal above the threshold', () => {
    const state = situation('taoist', { level: 5, hp: 80, maxHp: 100, mp: 60, maxMp: 60 });
    expect(chosen(state)).toEqual({ id: 'taoist_poison', target: 'enemy' });
  });

  it('opens with poison and then uses direct damage while it ticks', () => {
    const fresh = situation('taoist', { level: 10, hp: 100, maxHp: 100, mp: 60, maxMp: 60 });
    expect(chosen(fresh)).toEqual({ id: 'taoist_poison', target: 'enemy' });

    const ticking = situation('taoist', {
      level: 10,
      hp: 100,
      maxHp: 100,
      mp: 60,
      maxMp: 60,
      activeTargetDots: new Set(['taoist_poison']),
    });
    expect(chosen(ticking)).toEqual({ id: 'taoist_soul_fire', target: 'enemy' });
  });

  it('shields once when hurt and unshielded, and not while a shield holds', () => {
    const hurt = situation('warrior', {
      level: 5,
      hp: 70,
      maxHp: 100,
      mp: 30,
      maxMp: 30,
    });
    expect(chosen(hurt)).toEqual({ id: 'warrior_iron_skin', target: 'self' });

    const shielded = situation('warrior', {
      level: 5,
      hp: 70,
      maxHp: 100,
      mp: 30,
      maxMp: 30,
      shieldActive: true,
    });
    expect(chosen(shielded)).toEqual({ id: 'warrior_heavy_strike', target: 'enemy' });
  });

  it('keeps the newest heal when a class unlocks a stronger one', () => {
    const skills = {
      ...SKILLS,
      warrior_big_heal: {
        id: 'warrior_big_heal',
        classId: 'warrior' as const,
        name: '大治疗',
        description: 'test',
        levelRequirement: 10,
        mpCost: 10,
        cooldownMs: 8_000,
        rangeTiles: 1,
        target: 'self' as const,
        hotkey: '4',
        effect: { kind: 'heal' as const, baseHeal: 50, healPerLevel: 5 },
      },
    };
    const state = situation('warrior', { level: 10, hp: 40, mp: 30, maxMp: 30 });
    const action = selectAutoCombatAction(state, skills, RULE);
    expect(action.kind === 'skill' ? action.skill.id : 'basic').toBe('warrior_big_heal');
  });
});
