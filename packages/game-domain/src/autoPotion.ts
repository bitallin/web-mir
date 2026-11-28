import type { AutoPotionRule } from '@web-legend/contracts';

/** One bag stack the auto-attack loop may consider drinking (ADR-056). */
export type AutoPotionItem = {
  readonly itemId: string;
  readonly templateId: string;
  readonly name: string;
  readonly healHp: number;
  readonly healMp: number;
  readonly levelRequirement: number;
  readonly quantity: number;
};

export type AutoPotionSituation = {
  readonly hp: number;
  readonly maxHp: number;
  readonly mp: number;
  readonly maxMp: number;
  readonly level: number;
  readonly items: readonly AutoPotionItem[];
  /** Bag templates reserved by active collect quests; the loop must not drink them. */
  readonly excludedTemplateIds?: ReadonlySet<string>;
  /** Specific stacks already offered in an open trade. */
  readonly excludedItemIds?: ReadonlySet<string>;
};

export type AutoPotionChoice = {
  readonly kind: 'hp' | 'mp';
  readonly itemId: string;
  readonly templateId: string;
  readonly name: string;
  readonly healHp: number;
  readonly healMp: number;
};

type PotionStat = 'healHp' | 'healMp';

function belowPermille(current: number, max: number, thresholdPermille: number): boolean {
  if (max <= 0) {
    return false;
  }
  const clamped = Math.max(0, Math.min(current, max));
  return clamped * 1_000 <= max * thresholdPermille;
}

/**
 * Picks the potion the server-side auto-attack loop should drink, or null when
 * nothing is needed or owned. The smallest potion that covers the missing
 * amount wins so a low-level character does not burn a large potion on a small
 * gap; when no stack is big enough the largest available is used. HP is served
 * before MP, matching the order players expect from an auto-hunt.
 *
 * All numbers come from the room's committed snapshot and the pinned content,
 * never from the client.
 */
export function selectAutoPotion(
  situation: AutoPotionSituation,
  rule: AutoPotionRule,
): AutoPotionChoice | null {
  const choose = (
    kind: 'hp' | 'mp',
    current: number,
    max: number,
    thresholdPermille: number,
    stat: PotionStat,
  ): AutoPotionChoice | null => {
    if (current <= 0 || !belowPermille(current, max, thresholdPermille)) {
      return null;
    }
    const missing = max - Math.min(current, max);
    if (missing <= 0) {
      return null;
    }
    const excluded = situation.excludedTemplateIds;
    const offered = situation.excludedItemIds;
    const candidates = situation.items.filter(
      (item) =>
        item.quantity > 0 &&
        item.levelRequirement <= situation.level &&
        item[stat] > 0 &&
        excluded?.has(item.templateId) !== true &&
        offered?.has(item.itemId) !== true,
    );
    if (candidates.length === 0) {
      return null;
    }
    const sorted = [...candidates].sort(
      (left, right) =>
        left[stat] - right[stat] ||
        left.templateId.localeCompare(right.templateId) ||
        left.itemId.localeCompare(right.itemId),
    );
    const choice = sorted.find((item) => item[stat] >= missing) ?? sorted[sorted.length - 1];
    if (choice === undefined) {
      return null;
    }
    return {
      kind,
      itemId: choice.itemId,
      templateId: choice.templateId,
      name: choice.name,
      healHp: choice.healHp,
      healMp: choice.healMp,
    };
  };

  const hpChoice = choose('hp', situation.hp, situation.maxHp, rule.hpBelowPermille, 'healHp');
  if (hpChoice !== null) {
    return hpChoice;
  }
  // Critical HP outranks mana: if the HP trigger is active but no HP potion is
  // usable, spend nothing rather than drinking mana while the character may die.
  if (
    situation.hp > 0 &&
    belowPermille(situation.hp, situation.maxHp, rule.hpBelowPermille) &&
    situation.maxHp - Math.min(situation.hp, situation.maxHp) > 0
  ) {
    return null;
  }
  return choose('mp', situation.mp, situation.maxMp, rule.mpBelowPermille, 'healMp');
}
