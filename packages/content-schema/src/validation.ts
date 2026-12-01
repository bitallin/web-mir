import {
  CONTENT_SECTIONS,
  contentBundleSchema,
  isMapTileWalkable,
  type ContentBundle,
  type ContentIssue,
  type ContentSection,
  type QuestContent,
} from '@web-legend/contracts';
import { MAP_MANIFESTS } from '@web-legend/contracts/maps';

export type ContentValidationResult = {
  valid: boolean;
  bundle: ContentBundle | null;
  issues: ContentIssue[];
};

const MAX_ISSUES = 500;

function issue(
  issues: ContentIssue[],
  severity: ContentIssue['severity'],
  path: string,
  message: string,
): void {
  if (issues.length >= MAX_ISSUES) {
    return;
  }
  issues.push({ severity, path, message });
}

function zodPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) {
    return 'bundle';
  }
  return path.map((segment) => String(segment)).join('.');
}

function validateClasses(bundle: ContentBundle, issues: ContentIssue[]): void {
  for (const [key, definition] of Object.entries(bundle.classes)) {
    const path = `classes.${key}`;
    if (key !== definition.id) {
      issue(issues, 'error', path, `职业键名 "${key}" 与 id "${definition.id}" 不一致`);
    }
    const seen = new Set<string>();
    let hasClassWeapon = false;
    for (const [index, entry] of definition.starterKit.entries()) {
      const entryPath = `${path}.starterKit.${String(index)}`;
      const item = bundle.items[entry.templateId];
      if (item === undefined) {
        issue(issues, 'error', entryPath, `初始物品 "${entry.templateId}" 不存在`);
        continue;
      }
      if (seen.has(entry.templateId)) {
        issue(issues, 'error', entryPath, `初始物品 "${entry.templateId}" 重复`);
      }
      seen.add(entry.templateId);
      if (entry.quantity > item.maxStack) {
        issue(
          issues,
          'error',
          entryPath,
          `初始数量 ${String(entry.quantity)} 超过 "${entry.templateId}" 的堆叠上限 ${String(item.maxStack)}`,
        );
      }
      if (item.levelRequirement > 1) {
        issue(issues, 'error', entryPath, `初始物品 "${entry.templateId}" 需求等级高于 1`);
      }
      if (item.kind === 'weapon' || item.kind === 'armor') {
        if (item.classId !== undefined && item.classId !== key) {
          issue(
            issues,
            'error',
            entryPath,
            `初始装备 "${entry.templateId}" 限定职业 ${item.classId}，不能给 ${key}`,
          );
        }
        if (item.kind === 'weapon') {
          hasClassWeapon = true;
        }
      }
    }
    if (!hasClassWeapon) {
      issue(issues, 'error', path, '职业初始装备必须包含一件武器');
    }
  }
}

function validateSkills(bundle: ContentBundle, issues: ContentIssue[]): void {
  const hotkeys = new Map<string, Set<string>>();
  for (const [key, skill] of Object.entries(bundle.skills)) {
    const path = `skills.${key}`;
    if (key !== skill.id) {
      issue(issues, 'error', path, `技能键名 "${key}" 与 id "${skill.id}" 不一致`);
    }
    const classHotkeys = hotkeys.get(skill.classId) ?? new Set<string>();
    if (classHotkeys.has(skill.hotkey)) {
      issue(issues, 'error', path, `${skill.classId} 的快捷键 ${skill.hotkey} 已被占用`);
    }
    classHotkeys.add(skill.hotkey);
    hotkeys.set(skill.classId, classHotkeys);

    if (skill.effect.kind === 'heal' && skill.target !== 'self') {
      issue(issues, 'error', `${path}.target`, '治疗技能只能以自身为目标');
    }
    if (skill.effect.kind === 'shield' && skill.target !== 'self') {
      issue(issues, 'error', `${path}.target`, '护盾技能只能以自身为目标');
    }
    if (
      (skill.effect.kind === 'directDamage' || skill.effect.kind === 'dot') &&
      skill.target !== 'enemy'
    ) {
      issue(issues, 'error', `${path}.target`, '伤害技能必须以敌方为目标');
    }
    if (skill.effect.kind === 'dot') {
      if (skill.effect.durationMs < skill.effect.tickIntervalMs) {
        issue(issues, 'error', `${path}.effect.durationMs`, '持续伤害时长不能短于一个跳伤间隔');
      }
      if (skill.cooldownMs > 0 && skill.cooldownMs < skill.effect.durationMs) {
        issue(
          issues,
          'warning',
          `${path}.cooldownMs`,
          '冷却短于持续时间；重复施放只会刷新而不会叠层，剩余跳伤会被覆盖',
        );
      }
    }
  }

  for (const classId of Object.keys(bundle.classes)) {
    const skills = Object.values(bundle.skills).filter((skill) => skill.classId === classId);
    if (skills.length === 0) {
      issue(issues, 'error', `classes.${classId}`, '职业至少需要一个技能');
    }
  }
}

function validateMonsters(bundle: ContentBundle, issues: ContentIssue[]): void {
  for (const [key, monster] of Object.entries(bundle.monsters)) {
    const path = `monsters.${key}`;
    if (key !== monster.id) {
      issue(issues, 'error', path, `怪物键名 "${key}" 与 id "${monster.id}" 不一致`);
    }
    if (monster.leashTiles < monster.aggroTiles) {
      issue(issues, 'error', path, '脱战距离不能小于仇恨距离');
    }
    if (monster.moveSpeedUnitsPerSecond === 0) {
      issue(issues, 'warning', path, '怪物移动速度为 0，只会原地战斗');
    }
    if (monster.windupRadiusTiles !== undefined && (monster.windupMs ?? 0) === 0) {
      issue(issues, 'error', `${path}.windupRadiusTiles`, '设置了闪避半径但没有攻击前摇');
    }
    if (
      monster.windupMs !== undefined &&
      monster.windupMs > 0 &&
      monster.windupMs >= monster.attackIntervalMs
    ) {
      issue(issues, 'warning', `${path}.windupMs`, '攻击前摇不短于攻击间隔，节奏可能异常');
    }
    if (monster.enrage !== undefined) {
      const enrage = monster.enrage;
      if (enrage.windupRadiusTiles !== undefined && (monster.windupMs ?? 0) === 0) {
        issue(
          issues,
          'error',
          `${path}.enrage.windupRadiusTiles`,
          '狂暴阶段扩大了闪避半径，但怪物没有攻击前摇',
        );
      }
      if (
        enrage.attackMultiplier === undefined &&
        enrage.attackIntervalMultiplier === undefined &&
        enrage.moveSpeedMultiplier === undefined &&
        enrage.windupRadiusTiles === undefined
      ) {
        issue(issues, 'warning', `${path}.enrage`, '狂暴阶段没有改变任何数值');
      }
    }
    const table = bundle.lootTables[key];
    if (table === undefined) {
      issue(issues, 'error', path, `怪物 "${key}" 缺少掉落表`);
      continue;
    }
    if (monster.level > 100) {
      issue(issues, 'error', path, '怪物等级不能超过 100');
    }
    if (table.entries.length === 0) {
      issue(issues, 'warning', `lootTables.${key}`, '掉落表没有物品条目，只会给经验与金币');
    }
  }
}

function validateItems(bundle: ContentBundle, issues: ContentIssue[]): void {
  const looted = new Set<string>();
  for (const table of Object.values(bundle.lootTables)) {
    for (const entry of table.entries) {
      looted.add(entry.templateId);
    }
  }
  const starter = new Set<string>();
  for (const definition of Object.values(bundle.classes)) {
    for (const entry of definition.starterKit) {
      starter.add(entry.templateId);
    }
  }

  for (const [key, item] of Object.entries(bundle.items)) {
    const path = `items.${key}`;
    if (key !== item.id) {
      issue(issues, 'error', path, `物品键名 "${key}" 与 id "${item.id}" 不一致`);
    }
    if (item.quality !== undefined && item.kind !== 'weapon' && item.kind !== 'armor') {
      issue(issues, 'error', `${path}.quality`, '只有武器和防具可以设置品质');
    }

    const expectedSlot = item.kind === 'weapon' ? 'weapon' : item.kind === 'armor' ? 'armor' : null;
    if (item.appearance !== undefined && item.kind !== 'weapon') {
      issue(issues, 'error', `${path}.appearance`, 'appearance 只用于武器外观');
    }
    if (item.appearanceSet !== undefined && item.kind !== 'armor') {
      issue(issues, 'error', `${path}.appearanceSet`, 'appearanceSet 只用于护甲套装');
    }
    if (expectedSlot === null) {
      if (item.equipSlot !== undefined) {
        issue(issues, 'error', `${path}.equipSlot`, `${item.kind} 不能装备`);
      }
      if (item.classId !== undefined) {
        issue(issues, 'error', `${path}.classId`, `${item.kind} 不能限定职业`);
      }
      if (
        item.attackBonus !== 0 ||
        item.defenseBonus !== 0 ||
        item.maxHpBonus !== 0 ||
        item.maxMpBonus !== 0
      ) {
        issue(issues, 'error', path, '非装备物品不能带属性加成');
      }
    } else if (item.equipSlot !== expectedSlot) {
      issue(issues, 'error', `${path}.equipSlot`, `${item.kind} 必须占用 ${expectedSlot} 槽`);
    }

    if (item.kind === 'consumable' && item.healHp === 0 && item.healMp === 0) {
      issue(issues, 'error', path, '消耗品必须恢复生命或法力');
    }
    if (!item.stackable && item.maxStack !== 1) {
      issue(issues, 'error', `${path}.maxStack`, '不可堆叠物品的堆叠上限必须为 1');
    }
    if (item.stackable && item.maxStack < 2) {
      issue(issues, 'error', `${path}.maxStack`, '可堆叠物品的堆叠上限必须大于 1');
    }

    const buyPrice = item.buyPrice ?? 0;
    const sellPrice = item.sellPrice ?? 0;
    if (buyPrice > 0 && sellPrice >= buyPrice) {
      issue(issues, 'error', path, '收购价必须低于出售价，否则玩家可无限兑换金币');
    }
    const honorPrice = item.honorPrice ?? 0;
    if (honorPrice > 0 && buyPrice > 0) {
      issue(issues, 'error', `${path}.honorPrice`, '荣誉物品不能同时在金币商店出售');
    }
    if (honorPrice > 0 && sellPrice > 0) {
      issue(issues, 'error', `${path}.sellPrice`, '荣誉物品不能有出售价，否则可以用荣誉兑换金币');
    }
    if (
      (item.kind === 'weapon' || item.kind === 'armor') &&
      buyPrice === 0 &&
      honorPrice === 0 &&
      !looted.has(key) &&
      !starter.has(key)
    ) {
      issue(
        issues,
        'warning',
        path,
        '装备当前无法获得：加入掉落表、设置出售价、荣誉价格或作为初始装备',
      );
    }
  }
}

function validateLootTables(bundle: ContentBundle, issues: ContentIssue[]): void {
  for (const [key, table] of Object.entries(bundle.lootTables)) {
    const path = `lootTables.${key}`;
    if (bundle.monsters[key] === undefined) {
      issue(issues, 'error', path, `掉落表 "${key}" 没有对应怪物`);
    }
    if (table.goldMax < table.goldMin) {
      issue(issues, 'error', path, '金币上限不能小于下限');
    }
    const templates = new Set<string>();
    for (const [index, entry] of table.entries.entries()) {
      const entryPath = `${path}.entries.${String(index)}`;
      if (bundle.items[entry.templateId] === undefined) {
        issue(issues, 'error', entryPath, `物品 "${entry.templateId}" 不存在`);
      }
      if (templates.has(entry.templateId)) {
        issue(issues, 'error', entryPath, `物品 "${entry.templateId}" 在同一掉落表中重复`);
      }
      templates.add(entry.templateId);
      if (entry.maxQuantity < entry.minQuantity) {
        issue(issues, 'error', entryPath, '数量上限不能小于下限');
      }
      const item = bundle.items[entry.templateId];
      if (item !== undefined && !item.stackable && entry.maxQuantity > 1) {
        issue(issues, 'warning', entryPath, `不可堆叠物品 "${entry.templateId}" 可能掉落多件`);
      }
    }
  }
}

function validateMaps(bundle: ContentBundle, issues: ContentIssue[]): void {
  const usedMonsters = new Set<string>();
  for (const map of MAP_MANIFESTS) {
    for (const [index, spawn] of map.monsterSpawns.entries()) {
      const path = `maps.${map.mapId}.monsterSpawns.${String(index)}`;
      if (bundle.monsters[spawn.monsterId] === undefined) {
        issue(issues, 'error', path, `刷点引用了不存在的怪物 "${spawn.monsterId}"`);
        continue;
      }
      usedMonsters.add(spawn.monsterId);
      if (!isMapTileWalkable(map, spawn.tile.x, spawn.tile.y)) {
        issue(
          issues,
          'error',
          path,
          `刷点 (${String(spawn.tile.x)}, ${String(spawn.tile.y)}) 不在可走区域`,
        );
      }
    }
  }
  for (const monsterId of Object.keys(bundle.monsters)) {
    if (!usedMonsters.has(monsterId)) {
      issue(issues, 'warning', `monsters.${monsterId}`, '没有地图刷点使用该怪物');
    }
  }
}

/**
 * Gear enhancement costs are paid in gold and one material (ADR-054). A release
 * that points at a missing or non-material template, or lists the wrong number
 * of steps, would make the command unusable or spendable on a bound item, so
 * those combinations are errors rather than warnings.
 */
function validateEnhancementRule(bundle: ContentBundle, issues: ContentIssue[]): void {
  const rule = bundle.rules?.enhancement;
  if (rule === undefined) {
    return;
  }
  if (rule.levels.length !== rule.maxLevel) {
    issue(
      issues,
      'error',
      'rules.enhancement.levels',
      `强化等级费用应为 ${String(rule.maxLevel)} 档，实际 ${String(rule.levels.length)} 档`,
    );
  }
  const material = bundle.items[rule.materialTemplateId];
  if (material === undefined) {
    issue(
      issues,
      'error',
      'rules.enhancement.materialTemplateId',
      `强化材料 "${rule.materialTemplateId}" 不存在`,
    );
  } else if (material.kind !== 'material') {
    issue(
      issues,
      'error',
      'rules.enhancement.materialTemplateId',
      `强化材料 "${rule.materialTemplateId}" 必须是材料类物品`,
    );
  } else if (!material.stackable) {
    issue(
      issues,
      'error',
      'rules.enhancement.materialTemplateId',
      `强化材料 "${rule.materialTemplateId}" 必须可堆叠`,
    );
  } else if (material.buyPrice !== undefined) {
    issue(
      issues,
      'warning',
      'rules.enhancement.materialTemplateId',
      '强化材料可在商店购买，强化成本会被金币直接替代',
    );
  }
  for (const [index, level] of rule.levels.entries()) {
    if (level.gold === 0 && level.materials === 0) {
      issue(
        issues,
        'error',
        `rules.enhancement.levels.${String(index)}`,
        `+${String(index + 1)} 没有金币或材料成本，强化不消耗任何资源`,
      );
    }
  }
}

/**
 * Auto potion lets the server-owned auto-attack loop spend the player's own
 * consumables (ADR-056). A release that enables it without any matching potion
 * would warn every fight and never heal, so that is an error; thresholds that
 * would chug potions at full health are warnings.
 */
function validateAutoCombatRule(bundle: ContentBundle, issues: ContentIssue[]): void {
  const potion = bundle.rules?.autoCombat?.potion;
  if (potion === undefined) {
    return;
  }
  if (!Object.values(bundle.items).some((item) => item.kind === 'consumable' && item.healHp > 0)) {
    issue(
      issues,
      'error',
      'rules.autoCombat.potion.hpBelowPermille',
      '自动喝药已启用，但内容中没有可恢复生命的消耗品',
    );
  }
  if (
    potion.mpBelowPermille > 0 &&
    !Object.values(bundle.items).some((item) => item.kind === 'consumable' && item.healMp > 0)
  ) {
    issue(
      issues,
      'error',
      'rules.autoCombat.potion.mpBelowPermille',
      '自动喝药已启用法力阈值，但内容中没有可恢复法力的消耗品',
    );
  }
  if (potion.hpBelowPermille >= 900) {
    issue(
      issues,
      'warning',
      'rules.autoCombat.potion.hpBelowPermille',
      '生命阈值接近满血，自动战斗会频繁消耗药水',
    );
  }
  if (potion.cooldownMs < 500) {
    issue(
      issues,
      'warning',
      'rules.autoCombat.potion.cooldownMs',
      '喝药间隔低于 0.5 秒，连续战斗会迅速耗尽药水',
    );
  }
}

function validateRules(bundle: ContentBundle, issues: ContentIssue[]): void {
  validatePartyRule(bundle, issues);
  validateDungeonRule(bundle, issues);
  validateEnhancementRule(bundle, issues);
  validateAutoCombatRule(bundle, issues);
  validatePvpRule(bundle, issues);
  validateAuctionRule(bundle, issues);
  const rule = bundle.rules?.deathPenalty;
  if (rule === undefined) {
    return;
  }
  if (rule.protectBelowLevel < 2) {
    issue(
      issues,
      'warning',
      'rules.deathPenalty.protectBelowLevel',
      '保护阈值低于 2 级时 1 级玩家也会损失经验',
    );
  }
  if (rule.xpLossPermille === 0) {
    issue(
      issues,
      'warning',
      'rules.deathPenalty.xpLossPermille',
      '死亡经验损失为 0，死亡不产生成长代价',
    );
  } else if (rule.xpLossPermille > 300) {
    issue(
      issues,
      'warning',
      'rules.deathPenalty.xpLossPermille',
      '单次死亡损失超过当前等级经验的 30%，可能让低等级玩家挫败',
    );
  }
}

/**
 * Dungeon entry limits reset with the same realm day as dailies (ADR-052).
 * A release that caps entries without a reset boundary would lock players out
 * permanently, so that combination is an error rather than a warning.
 */
function validateDungeonRule(bundle: ContentBundle, issues: ContentIssue[]): void {
  const rule = bundle.rules?.dungeon;
  if (rule === undefined) {
    return;
  }
  if (bundle.rules?.dailyReset === undefined) {
    issue(issues, 'error', 'rules.dungeon', '副本日限需要 rules.dailyReset 描述重置时间');
  }
  if (rule.clearReward.exp === 0 && rule.clearReward.gold === 0) {
    issue(issues, 'warning', 'rules.dungeon.clearReward', '通关奖励为空，通关没有额外回报');
  }
}

/**
 * PvP records and honour (ADR-058). A kill only counts when the victim is
 * within the level gap, which is what keeps a max-level character from padding
 * the board with low-level alts. Zero honour is legal but produces a board
 * with no reward, so it is surfaced as a warning.
 */
function validatePvpRule(bundle: ContentBundle, issues: ContentIssue[]): void {
  const rule = bundle.rules?.pvp;
  if (rule === undefined) {
    return;
  }
  if (rule.honorPerKill === 0) {
    issue(issues, 'warning', 'rules.pvp.honorPerKill', 'PvP 击杀不产生荣誉，击杀榜只有计数');
  }
  if (rule.honorLevelGap > 20) {
    issue(
      issues,
      'warning',
      'rules.pvp.honorLevelGap',
      '荣耀等级差大于 20 级，远低于自身等级的击杀仍会计入荣誉',
    );
  }
}

/**
 * The auction only works where a `role=auctioneer` NPC exists (ADR-061).
 * A release can still be prepared before the map code deploys, so a missing
 * NPC is a warning instead of an error; a rule with no gold sink is surfaced
 * because the house is then a pure item-transfer service.
 */
function validateAuctionRule(bundle: ContentBundle, issues: ContentIssue[]): void {
  const rule = bundle.rules?.auction;
  const auctioneers = MAP_MANIFESTS.flatMap((map) =>
    map.npcPoints.filter((npc) => npc.role === 'auctioneer'),
  );
  if (rule === undefined) {
    if (auctioneers.length > 0) {
      issue(
        issues,
        'warning',
        'rules.auction',
        '地图中存在拍卖师，但内容未配置 rules.auction，拍卖行不会开放',
      );
    }
    return;
  }
  if (auctioneers.length === 0) {
    issue(
      issues,
      'warning',
      'rules.auction',
      '内容配置了拍卖规则，但当前编译地图没有 role=auctioneer 的 NPC',
    );
  }
  if (rule.taxPermille === 0 && rule.listingFeePermille === 0 && rule.minListingFee === 0) {
    issue(issues, 'warning', 'rules.auction', '拍卖不收取任何费用，金币没有回收端');
  }
  if (rule.taxPermille > 200) {
    issue(
      issues,
      'warning',
      'rules.auction.taxPermille',
      '拍卖税率超过 20%，玩家通过拍卖出售物品的意愿会明显下降',
    );
  }
}

function validatePartyRule(bundle: ContentBundle, issues: ContentIssue[]): void {
  const rule = bundle.rules?.party;
  if (rule === undefined) {
    return;
  }
  if (rule.assistSharePermille === 0) {
    issue(
      issues,
      'warning',
      'rules.party.assistSharePermille',
      '组队不共享击杀经验，组队只提供名单与协作',
    );
  }
  if (rule.assistRangeTiles < 3) {
    issue(
      issues,
      'warning',
      'rules.party.assistRangeTiles',
      '共享经验范围小于 3 格，队友必须紧贴怪物才能分享',
    );
  }
}

/**
 * Collect objectives hand over items from the bag (ADR-040). The rules keep a
 * daily from becoming a gold faucet and keep the objective reachable:
 * - a daily cannot ask for a shop-buyable item (buy gold -> get gold reward);
 * - the item must be a material or consumable, so bound starter gear is safe;
 * - the same item cannot also be a reward of the same quest.
 */
function validateCollectObjective(
  quest: QuestContent,
  bundle: ContentBundle,
  path: string,
  issues: ContentIssue[],
): void {
  if (quest.objective.kind !== 'collect') {
    return;
  }
  const item = bundle.items[quest.objective.templateId];
  if (item === undefined) {
    issue(
      issues,
      'error',
      `${path}.objective.templateId`,
      `收集目标物品 "${quest.objective.templateId}" 不存在`,
    );
    return;
  }
  if (item.kind !== 'material' && item.kind !== 'consumable') {
    issue(
      issues,
      'error',
      `${path}.objective.templateId`,
      '收集目标必须是材料或消耗品，不能是装备',
    );
  }
  if (quest.repeat === 'daily' && ((item.buyPrice ?? 0) > 0 || (item.honorPrice ?? 0) > 0)) {
    issue(
      issues,
      'error',
      `${path}.objective.templateId`,
      '每日收集任务不能要求可从商店购买的物品，否则金币或荣誉可以直接兑换奖励',
    );
  }
  if (quest.rewards.items.some((entry) => entry.templateId === item.id)) {
    issue(
      issues,
      'error',
      `${path}.rewards.items`,
      `收集目标 "${item.id}" 不能同时作为该任务的奖励物品`,
    );
  }
  const dropped = Object.values(bundle.lootTables).some((table) =>
    table.entries.some((entry) => entry.templateId === item.id),
  );
  if (!dropped && (item.buyPrice ?? 0) === 0 && (item.honorPrice ?? 0) === 0) {
    issue(
      issues,
      'warning',
      `${path}.objective.templateId`,
      `目标物品 "${item.id}" 没有任何掉落或商店来源，任务可能无法完成`,
    );
  }
}

/**
 * Arrival objectives are resolved against the compiled maps, so a target that
 * does not exist, falls outside the map or lands on a blocked tile is caught
 * before publication (ADR-042).
 */
function validateReachObjective(quest: QuestContent, path: string, issues: ContentIssue[]): void {
  if (quest.objective.kind !== 'reach') {
    return;
  }
  const objective = quest.objective;
  const map = MAP_MANIFESTS.find((entry) => entry.mapId === objective.mapId);
  if (map === undefined) {
    issue(issues, 'error', `${path}.objective.mapId`, `目标地图 "${objective.mapId}" 不存在`);
    return;
  }
  if (
    objective.tile.x < 0 ||
    objective.tile.y < 0 ||
    objective.tile.x >= map.width ||
    objective.tile.y >= map.height
  ) {
    issue(
      issues,
      'error',
      `${path}.objective.tile`,
      `到达目标 (${String(objective.tile.x)},${String(objective.tile.y)}) 超出地图 ${map.width}×${map.height}`,
    );
    return;
  }
  if (!isMapTileWalkable(map, objective.tile.x, objective.tile.y)) {
    issue(issues, 'error', `${path}.objective.tile`, '到达目标必须位于可行走格');
  }
}

function validateQuests(bundle: ContentBundle, issues: ContentIssue[]): void {
  const quests = bundle.quests;
  if (quests === undefined) {
    return;
  }
  const npcIds = new Set(MAP_MANIFESTS.flatMap((map) => map.npcPoints.map((npc) => npc.id)));
  const spawnedMonsters = new Set(
    MAP_MANIFESTS.flatMap((map) => map.monsterSpawns.map((spawn) => spawn.monsterId)),
  );

  for (const [key, quest] of Object.entries(quests)) {
    const path = `quests.${key}`;
    if (key !== quest.id) {
      issue(issues, 'error', path, `任务键名 "${key}" 与 id "${quest.id}" 不一致`);
    }
    if (!npcIds.has(quest.giverNpcId)) {
      issue(issues, 'error', `${path}.giverNpcId`, `发布 NPC "${quest.giverNpcId}" 不在任何地图中`);
    }
    if (quest.repeat === 'daily') {
      if (bundle.rules?.dailyReset === undefined) {
        issue(issues, 'error', `${path}.repeat`, '每日任务需要 rules.dailyReset 描述重置时间');
      }
      if (quest.prerequisiteQuestId !== undefined) {
        issue(issues, 'error', `${path}.prerequisiteQuestId`, '每日任务不能设置前置任务');
      }
    }
    if (quest.prerequisiteQuestId !== undefined) {
      if (quest.prerequisiteQuestId === quest.id) {
        issue(issues, 'error', `${path}.prerequisiteQuestId`, '任务不能以自己为前置');
      } else {
        const prerequisite = quests[quest.prerequisiteQuestId];
        if (prerequisite === undefined) {
          issue(
            issues,
            'error',
            `${path}.prerequisiteQuestId`,
            `前置任务 "${quest.prerequisiteQuestId}" 不存在`,
          );
        } else if (prerequisite.levelRequirement > quest.levelRequirement) {
          issue(
            issues,
            'warning',
            `${path}.levelRequirement`,
            '等级要求低于前置任务，玩家可能接不到前置',
          );
        }
      }
    }

    if (quest.objective.kind === 'kill') {
      const monster = bundle.monsters[quest.objective.monsterId];
      if (monster === undefined) {
        issue(
          issues,
          'error',
          `${path}.objective.monsterId`,
          `目标怪物 "${quest.objective.monsterId}" 不存在`,
        );
      } else {
        if (!spawnedMonsters.has(monster.id)) {
          issue(
            issues,
            'warning',
            `${path}.objective.monsterId`,
            `目标怪物 "${monster.id}" 没有地图刷点，任务无法完成`,
          );
        }
        if (monster.level > quest.levelRequirement + 5) {
          issue(
            issues,
            'warning',
            `${path}.levelRequirement`,
            `任务等级 ${String(quest.levelRequirement)} 远低于目标怪物等级 ${String(monster.level)}`,
          );
        }
      }
    } else if (quest.objective.kind === 'collect') {
      validateCollectObjective(quest, bundle, path, issues);
    } else {
      validateReachObjective(quest, path, issues);
    }

    for (const [index, reward] of quest.rewards.items.entries()) {
      const rewardPath = `${path}.rewards.items.${String(index)}`;
      const item = bundle.items[reward.templateId];
      if (item === undefined) {
        issue(issues, 'error', rewardPath, `奖励物品 "${reward.templateId}" 不存在`);
        continue;
      }
      if (reward.quantity > item.maxStack) {
        issue(
          issues,
          'error',
          rewardPath,
          `奖励数量 ${String(reward.quantity)} 超过 "${reward.templateId}" 的堆叠上限 ${String(item.maxStack)}`,
        );
      }
    }

    if (quest.rewards.exp === 0 && quest.rewards.gold === 0 && quest.rewards.items.length === 0) {
      issue(issues, 'warning', `${path}.rewards`, '任务没有任何奖励');
    }
  }

  // A daily quest is claimed again every day, so it cannot be the "claimed"
  // prerequisite of a one-time chain step (ADR-038).
  for (const [key, quest] of Object.entries(quests)) {
    if (quest.prerequisiteQuestId === undefined) {
      continue;
    }
    if (quests[quest.prerequisiteQuestId]?.repeat === 'daily') {
      issue(issues, 'error', `quests.${key}.prerequisiteQuestId`, '一次性任务不能以每日任务为前置');
    }
  }

  // A prerequisite loop is never reachable: every task in the loop is locked
  // forever. Detect it here instead of shipping an unplayable chain.
  for (const questId of Object.keys(quests)) {
    const seen = new Set<string>();
    let current: string | undefined = questId;
    while (current !== undefined) {
      if (seen.has(current)) {
        issue(issues, 'error', `quests.${questId}.prerequisiteQuestId`, '任务前置形成循环');
        break;
      }
      seen.add(current);
      current = quests[current]?.prerequisiteQuestId;
    }
  }
}

/**
 * Schema and semantic validation. The returned bundle is present whenever the
 * JSON shape is valid, even if semantic errors remain, so the admin UI can
 * preview and fix a draft before publishing.
 */
export function validateContentBundle(input: unknown): ContentValidationResult {
  const parsed = contentBundleSchema.safeParse(input);
  if (!parsed.success) {
    const issues: ContentIssue[] = parsed.error.issues.slice(0, MAX_ISSUES).map((zodIssue) => ({
      severity: 'error',
      path: zodPath(zodIssue.path),
      message: zodIssue.message.slice(0, 300),
    }));
    return { valid: false, bundle: null, issues };
  }

  const issues: ContentIssue[] = [];
  validateClasses(parsed.data, issues);
  validateSkills(parsed.data, issues);
  validateMonsters(parsed.data, issues);
  validateItems(parsed.data, issues);
  validateLootTables(parsed.data, issues);
  validateRules(parsed.data, issues);
  validateQuests(parsed.data, issues);
  validateMaps(parsed.data, issues);

  return {
    valid: issues.every((entry) => entry.severity !== 'error'),
    bundle: parsed.data,
    issues,
  };
}

export function assertValidContentBundle(bundle: unknown): ContentBundle {
  const result = validateContentBundle(bundle);
  if (!result.valid || result.bundle === null) {
    const first = result.issues.find((entry) => entry.severity === 'error');
    throw new Error(
      first === undefined
        ? 'content bundle is invalid'
        : `content bundle is invalid at ${first.path}: ${first.message}`,
    );
  }
  return result.bundle;
}

export function contentSectionsList(): readonly ContentSection[] {
  return CONTENT_SECTIONS;
}
