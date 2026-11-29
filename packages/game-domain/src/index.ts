export { selectAutoCombatAction } from './autoCombat';
export type { AutoCombatAction, AutoCombatSituation } from './autoCombat';

export { selectAutoPotion } from './autoPotion';
export type { AutoPotionChoice, AutoPotionItem, AutoPotionSituation } from './autoPotion';

export { BASIC_ATTACK_MODIFIER, combatStatsAsOffense, distanceInTiles, rollAttack } from './combat';
export type { AttackModifier, AttackRoll, DefenseStats, OffenseStats, Rng } from './combat';

export {
  COMBAT_CONTENT_VERSION,
  DEFAULT_CONTENT_BUNDLE,
  MONSTER_CATALOG,
  SKILL_CATALOG,
  requireMonster,
  requireSkill,
  skillsForClass,
} from './content';
export type {
  DamageEffect,
  HealEffect,
  MonsterDefinition,
  SkillDefinition,
  SkillEffect,
  SkillTarget,
} from './content';

export { CombatWorld } from './combatWorld';
export type {
  CombatCommandResult,
  CombatGrid,
  CombatMonsterSnapshot,
  CombatPlayerInput,
  CombatPlayerSnapshot,
  CombatProfileData,
  CombatRejection,
  CombatWorldOptions,
  Pathfinder,
  UnitPoint,
} from './combatWorld';

export { combatStatsFor, MAX_COMBAT_LEVEL } from './stats';
export type { CombatStats } from './stats';

export { honorForKill, honorForPvpKill } from './pvp';

export { monsterStatsAtPhase } from './monsterPhase';
export type { MonsterPhaseStats } from './monsterPhase';

export {
  ITEM_CATALOG,
  STARTER_GOLD,
  STARTER_KIT,
  canEquip,
  enhancedEquipmentBonuses,
  enhancedItemBonus,
  enhancementCost,
  equipmentBonuses,
  findInventoryPlacement,
  isConsumable,
  isShopQuantityAllowed,
  isTradeableItem,
  itemBuyPrice,
  itemSellPrice,
  purchaseCost,
  requireItem,
  saleValue,
  starterKitFor,
  statsWithEquipment,
} from './items';
export type {
  EnhancedEquippedItem,
  EquippedItem,
  EquipmentBonuses,
  InventoryPlacement,
  InventoryStack,
  ItemCatalog,
  ItemDefinition,
  StarterItem,
} from './items';

export { MONSTER_LOOT_TABLES, requireLootTable, rollLoot } from './loot';
export type { LootEntry, LootRoll, LootTable, RolledLootItem } from './loot';

export {
  MAX_CHARACTER_LEVEL,
  applyDeathPenalty,
  applyExperience,
  experienceForNextLevel,
} from './progression';
export type { DeathPenaltyResult } from './progression';
export type { ExperienceResult } from './progression';

export { createChatFilter, defaultChatFilter } from './social';
export type { ChatFilter, ChatFilterOptions, ChatFilterResult } from './social';

export {
  advanceQuestOnKill,
  dailyPeriodKey,
  nextDailyResetAt,
  questViewFor,
  questViewsFor,
  reachObjectiveMet,
  requireQuest,
} from './quests';
export type { QuestCatalog, QuestKillProgress, QuestRecordState, QuestViewContext } from './quests';
