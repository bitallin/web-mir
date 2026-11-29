import {
  DEFAULT_PVP_DIMINISHING,
  type PvpDiminishingRule,
  type PvpRule,
} from '@web-legend/contracts';

/**
 * Honour paid for one counted kill after diminishing returns (ADR-059).
 * `priorKills` is the number of counted kills of the same victim by the same
 * killer inside the rolling window, read before this kill is recorded.
 */
export function honorForKill(
  honorPerKill: number,
  priorKills: number,
  rule: PvpDiminishingRule = DEFAULT_PVP_DIMINISHING,
): number {
  if (honorPerKill <= 0) {
    return 0;
  }
  if (priorKills < rule.fullKills) {
    return honorPerKill;
  }
  if (priorKills < rule.fullKills + rule.reducedKills) {
    return Math.floor((honorPerKill * rule.reducedPercent) / 100);
  }
  return 0;
}

/** Convenience wrapper that reads the rule from a release's `rules.pvp`. */
export function honorForPvpKill(rule: PvpRule | undefined, priorKills: number): number {
  if (rule === undefined) {
    return 0;
  }
  return honorForKill(rule.honorPerKill, priorKills, rule.diminishing);
}
