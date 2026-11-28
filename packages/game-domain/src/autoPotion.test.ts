import type { AutoPotionRule } from '@web-legend/contracts';
import { BASE_CONTENT_BUNDLE } from '@web-legend/content-schema/base';
import { describe, expect, it } from 'vitest';

import { selectAutoPotion, type AutoPotionItem, type AutoPotionSituation } from './autoPotion';

const RULE: AutoPotionRule =
  BASE_CONTENT_BUNDLE.rules?.autoCombat?.potion ??
  (() => {
    throw new Error('baseline content must ship rules.autoCombat.potion');
  })();

const SMALL_HP: AutoPotionItem = {
  itemId: '0c7f0c9e-4a1c-4f0e-8f1e-111111111111',
  templateId: 'small_hp_potion',
  name: '金创药',
  healHp: 40,
  healMp: 0,
  levelRequirement: 1,
  quantity: 3,
};
const LARGE_HP: AutoPotionItem = {
  itemId: '0c7f0c9e-4a1c-4f0e-8f1e-222222222222',
  templateId: 'large_hp_potion',
  name: '疗伤药',
  healHp: 120,
  healMp: 0,
  levelRequirement: 5,
  quantity: 1,
};
const SMALL_MP: AutoPotionItem = {
  itemId: '0c7f0c9e-4a1c-4f0e-8f1e-333333333333',
  templateId: 'small_mp_potion',
  name: '魔法药',
  healHp: 0,
  healMp: 30,
  levelRequirement: 1,
  quantity: 2,
};

type SituationOverrides = Partial<AutoPotionSituation>;

function situation(overrides: SituationOverrides = {}): AutoPotionSituation {
  return {
    hp: 120,
    maxHp: 120,
    mp: 30,
    maxMp: 30,
    level: 1,
    items: [SMALL_HP, SMALL_MP],
    ...overrides,
  };
}

describe('auto-potion selection', () => {
  it('stays silent while the character is above the HP threshold', () => {
    // 49% HP is just above the baseline 40% threshold.
    expect(selectAutoPotion(situation({ hp: 59 }), RULE)).toBeNull();
  });

  it('drinks at the threshold and targets the HP stack first', () => {
    const choice = selectAutoPotion(situation({ hp: 48 }), RULE);
    expect(choice?.kind).toBe('hp');
    expect(choice?.templateId).toBe('small_hp_potion');
    expect(choice?.name).toBe('金创药');
  });

  it('prefers the smallest potion that covers the missing amount', () => {
    const choice = selectAutoPotion(
      situation({ level: 5, hp: 40, items: [SMALL_HP, LARGE_HP] }),
      RULE,
    );
    expect(choice?.templateId).toBe('large_hp_potion');
  });

  it('falls back to the largest owned potion when none covers the gap', () => {
    const choice = selectAutoPotion(situation({ hp: 30, items: [SMALL_HP] }), RULE);
    expect(choice?.templateId).toBe('small_hp_potion');
  });

  it('ignores potions above the character level', () => {
    expect(selectAutoPotion(situation({ hp: 40, items: [LARGE_HP] }), RULE)).toBeNull();
  });

  it('drinks a mana potion when HP is fine and mana is low', () => {
    const choice = selectAutoPotion(situation({ hp: 120, mp: 7 }), RULE);
    expect(choice?.kind).toBe('mp');
    expect(choice?.templateId).toBe('small_mp_potion');
  });

  it('never falls back to a mana potion while HP is critical', () => {
    // No HP potion owned; drinking mana would not save the character.
    expect(selectAutoPotion(situation({ hp: 30, mp: 7, items: [SMALL_MP] }), RULE)).toBeNull();
  });

  it('does not drink a mana potion when the release disables MP potions', () => {
    expect(
      selectAutoPotion(situation({ hp: 120, mp: 7 }), { ...RULE, mpBelowPermille: 0 }),
    ).toBeNull();
  });

  it('never drinks a bag stack reserved by an active collect quest', () => {
    const excludedTemplateIds = new Set(['small_hp_potion']);
    expect(selectAutoPotion(situation({ hp: 30, excludedTemplateIds }), RULE)).toBeNull();
  });

  it('skips only the stack offered in an open trade', () => {
    const offered: AutoPotionItem = {
      ...SMALL_HP,
      itemId: '0c7f0c9e-4a1c-4f0e-8f1e-555555555555',
    };
    const choice = selectAutoPotion(
      situation({ hp: 30, items: [SMALL_HP, offered], excludedItemIds: new Set([offered.itemId]) }),
      RULE,
    );
    expect(choice?.itemId).toBe(SMALL_HP.itemId);
    expect(
      selectAutoPotion(
        situation({ hp: 30, items: [offered], excludedItemIds: new Set([offered.itemId]) }),
        RULE,
      ),
    ).toBeNull();
  });

  it('ignores empty stacks and non-healing items', () => {
    const empty = { ...SMALL_HP, quantity: 0 };
    const material: AutoPotionItem = {
      ...SMALL_HP,
      itemId: '0c7f0c9e-4a1c-4f0e-8f1e-444444444444',
      templateId: 'slime_gel',
      name: '史莱姆凝胶',
      healHp: 0,
    };
    expect(selectAutoPotion(situation({ hp: 20, items: [empty, material] }), RULE)).toBeNull();
  });

  it('uses the pinned rule thresholds rather than fixed numbers', () => {
    const relaxed: AutoPotionRule = { ...RULE, hpBelowPermille: 800, mpBelowPermille: 0 };
    // 60% HP is above the baseline threshold but below the relaxed one.
    expect(selectAutoPotion(situation({ hp: 72 }), RULE)).toBeNull();
    expect(selectAutoPotion(situation({ hp: 72 }), relaxed)?.kind).toBe('hp');
  });
});
