import type { AutoCombatRule, CharacterClass } from '@web-legend/contracts';

import { skillsForClass, type SkillDefinition } from './content';

/**
 * Everything the server-side auto-attack loop already knows when it decides
 * whether to swing or to cast. Kept separate from `CombatWorld` so the choice
 * is a pure, table-testable function (ADR-055).
 */
export type AutoCombatSituation = {
  readonly classId: CharacterClass;
  readonly level: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly mp: number;
  readonly maxMp: number;
  readonly shieldActive: boolean;
  readonly cooldowns: ReadonlyMap<string, number>;
  readonly now: number;
  readonly targetDistanceTiles: number;
  /** Skill ids whose damage-over-time is already ticking on the target. */
  readonly activeTargetDots: ReadonlySet<string>;
};

export type AutoCombatAction =
  | { readonly kind: 'skill'; readonly skill: SkillDefinition; readonly target: 'self' | 'enemy' }
  | { readonly kind: 'basic' };

function hpPermille(hp: number, maxHp: number): number {
  if (maxHp <= 0) {
    return 0;
  }
  return Math.floor((hp * 1_000) / maxHp);
}

/**
 * Picks the class skill the server should cast instead of the next basic
 * swing. Rules keep the release in control: without `rules.autoCombat` the
 * loop stays basic-attack-only, so historical releases behave as published.
 *
 * The priority is defensive first (heal, then shield), then a damage-over-time
 * opener that is not already ticking, then the strongest ready direct-damage
 * skill. Mana reserve prevents a caster from spending the last points on a
 * nuke and then being unable to heal.
 */
export function selectAutoCombatAction(
  situation: AutoCombatSituation,
  skills: Readonly<Record<string, SkillDefinition>>,
  rule: AutoCombatRule | undefined,
): AutoCombatAction {
  if (rule === undefined) {
    return { kind: 'basic' };
  }
  const known = skillsForClass(situation.classId, skills).filter(
    (skill) => skill.levelRequirement <= situation.level,
  );
  // Newest skills first: a level-10 ultimate is strictly better than the
  // level-1 starter when both are ready and affordable.
  const options = [...known].reverse();

  const ready = (skill: SkillDefinition): boolean =>
    (situation.cooldowns.get(skill.id) ?? 0) <= situation.now;
  const affordable = (skill: SkillDefinition, reserveMp: number): boolean =>
    situation.mp - skill.mpCost >= reserveMp;

  const currentHpPermille = hpPermille(situation.hp, situation.maxHp);
  if (currentHpPermille <= rule.healBelowPermille) {
    const heal = options.find(
      (skill) =>
        skill.effect.kind === 'heal' &&
        skill.target === 'self' &&
        ready(skill) &&
        affordable(skill, 0),
    );
    if (heal !== undefined) {
      return { kind: 'skill', skill: heal, target: 'self' };
    }
  }
  if (currentHpPermille <= rule.shieldBelowPermille && !situation.shieldActive) {
    const shield = options.find(
      (skill) =>
        skill.effect.kind === 'shield' &&
        skill.target === 'self' &&
        ready(skill) &&
        affordable(skill, 0),
    );
    if (shield !== undefined) {
      return { kind: 'skill', skill: shield, target: 'self' };
    }
  }

  const reserveMp = Math.floor((situation.maxMp * rule.mpReservePermille) / 1_000);
  const usable = (skill: SkillDefinition): boolean =>
    skill.target === 'enemy' &&
    situation.targetDistanceTiles <= skill.rangeTiles &&
    ready(skill) &&
    affordable(skill, reserveMp);

  const opener = options.find(
    (skill) =>
      skill.effect.kind === 'dot' && !situation.activeTargetDots.has(skill.id) && usable(skill),
  );
  if (opener !== undefined) {
    return { kind: 'skill', skill: opener, target: 'enemy' };
  }
  const direct = options.find((skill) => skill.effect.kind === 'directDamage' && usable(skill));
  if (direct !== undefined) {
    return { kind: 'skill', skill: direct, target: 'enemy' };
  }
  return { kind: 'basic' };
}
