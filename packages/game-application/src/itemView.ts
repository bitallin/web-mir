import type { EnhancementRule, ItemView } from '@web-legend/contracts';
import {
  enhancedItemBonus,
  isTradeableItem,
  requireItem,
  type ItemCatalog,
} from '@web-legend/game-domain';
import type { ItemInstance } from '@web-legend/persistence';

/**
 * One wire view for an item instance. Shared by inventory snapshots and the
 * auction house so both show the same enhanced stats and trade eligibility.
 */
export function itemViewFromSnapshot(
  input: {
    itemId: string;
    templateId: string;
    quantity: number;
    enhancementLevel: number;
  },
  catalog: ItemCatalog,
  enhancementRule: EnhancementRule | undefined,
): ItemView {
  const definition = requireItem(input.templateId, catalog);
  const level = enhancementRule === undefined ? 0 : input.enhancementLevel;
  const permille = enhancementRule?.bonusPerLevelPermille ?? 0;
  return {
    itemId: input.itemId,
    templateId: input.templateId,
    name: definition.name,
    kind: definition.kind,
    quantity: input.quantity,
    ...(definition.equipSlot === undefined ? {} : { equipSlot: definition.equipSlot }),
    ...(definition.quality === undefined ? {} : { quality: definition.quality }),
    levelRequirement: definition.levelRequirement,
    attackBonus: enhancedItemBonus(definition.attackBonus, level, permille),
    defenseBonus: enhancedItemBonus(definition.defenseBonus, level, permille),
    maxHpBonus: enhancedItemBonus(definition.maxHpBonus, level, permille),
    maxMpBonus: enhancedItemBonus(definition.maxMpBonus, level, permille),
    healHp: definition.healHp,
    healMp: definition.healMp,
    tradeable: isTradeableItem(definition),
    ...(level > 0 ? { enhancementLevel: level } : {}),
  };
}

export function toItemView(
  row: ItemInstance,
  catalog: ItemCatalog,
  enhancementRule: EnhancementRule | undefined,
): ItemView {
  const view = itemViewFromSnapshot(
    {
      itemId: row.id,
      templateId: row.templateId,
      quantity: row.quantity,
      enhancementLevel: row.enhancementLevel,
    },
    catalog,
    enhancementRule,
  );
  return row.slotIndex === null ? view : { ...view, slotIndex: row.slotIndex };
}
