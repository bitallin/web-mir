import { DEFAULT_PVP_DIMINISHING, type PvpRule } from '@web-legend/contracts';
import { describe, expect, it } from 'vitest';

import { honorForKill, honorForPvpKill } from './pvp';

describe('honour diminishing returns', () => {
  const rule = DEFAULT_PVP_DIMINISHING;

  it('pays in full for the first kills of a victim', () => {
    expect(honorForKill(10, 0, rule)).toBe(10);
    expect(honorForKill(10, rule.fullKills - 1, rule)).toBe(10);
  });

  it('pays the reduced share for the next kills', () => {
    expect(honorForKill(10, rule.fullKills, rule)).toBe(5);
    expect(honorForKill(10, rule.fullKills + rule.reducedKills - 1, rule)).toBe(5);
  });

  it('pays nothing once the window allowance is exhausted', () => {
    expect(honorForKill(10, rule.fullKills + rule.reducedKills, rule)).toBe(0);
  });

  it('rounds a reduced share down to a whole point', () => {
    expect(honorForKill(7, 3, { ...rule, reducedPercent: 50 })).toBe(3);
  });

  it('pays nothing when the release disables honour', () => {
    expect(honorForKill(0, 0, rule)).toBe(0);
  });

  it('reads the per-release rule and treats a missing release rule as no honour', () => {
    const pvp: PvpRule = {
      honorPerKill: 20,
      honorLevelGap: 5,
      diminishing: { windowSeconds: 600, fullKills: 1, reducedKills: 1, reducedPercent: 25 },
    };
    expect(honorForPvpKill(pvp, 0)).toBe(20);
    expect(honorForPvpKill(pvp, 1)).toBe(5);
    expect(honorForPvpKill(pvp, 2)).toBe(0);
    expect(honorForPvpKill(undefined, 0)).toBe(0);
  });
});
