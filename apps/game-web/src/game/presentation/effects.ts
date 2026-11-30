import Phaser from 'phaser';

import type { ImpactView } from '../worldBridge';
import type { PresentationSettings } from './settings';

const DISPLAY_FONT = '"Noto Serif SC", "Songti SC", "SimSun", Georgia, serif';

/**
 * Combat-number skins. A theme (or a future skill/VFX pack) replaces this
 * table; scenes never spell out damage colours or sizes themselves.
 */
export type DamageKind =
  'damage' | 'critical' | 'periodic' | 'absorb' | 'miss' | 'heal' | 'shield' | 'notice';

type TextStyle = { color: string; size: number };

export const DAMAGE_STYLES: Record<DamageKind, TextStyle> = {
  damage: { color: '#ff7a6b', size: 16 },
  critical: { color: '#ffb347', size: 20 },
  periodic: { color: '#b48cf2', size: 16 },
  absorb: { color: '#7fb7ff', size: 14 },
  miss: { color: '#9a958a', size: 15 },
  heal: { color: '#8fd08a', size: 17 },
  shield: { color: '#7fb7ff', size: 15 },
  notice: { color: '#e5c15a', size: 16 },
};

export const EFFECT_TONES = {
  physical: { burst: 0xffe0a8, ring: 0xfff6e0, arc: 0xffe6b0 },
  critical: { burst: 0xffb347, ring: 0xfff6e0, arc: 0xffd27a },
  skill: { burst: 0xffd27a, ring: 0xfff6e0, arc: 0xffd27a },
} as const;

export type EffectVariant = keyof typeof EFFECT_TONES;

export const EFFECT_TIMING = {
  damageFloatMs: 850,
  damagePopMs: 90,
  impactMs: 900,
  slashMs: 260,
} as const;

const IMPACT_REACH = { normal: 20, critical: 26 } as const;

/**
 * All local combat presentation lives behind this layer: damage numbers,
 * swings, impact bursts and death puffs. It only consumes server events and
 * positions, so a different visual pack can replace it without touching the
 * scene or the simulation.
 */
export class CombatEffects {
  private readonly impacts: { x: number; y: number; expiresAt: number }[] = [];
  private readonly burstsEnabled: boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    settings: PresentationSettings,
  ) {
    this.burstsEnabled = settings.effects;
  }

  /** Damage numbers always render: they carry information, not decoration. */
  text(x: number, y: number, text: string, kind: DamageKind): void {
    const style = DAMAGE_STYLES[kind];
    const label = this.scene.add
      .text(x + Phaser.Math.Between(-7, 7), y, text, {
        fontFamily: DISPLAY_FONT,
        fontSize: `${String(style.size)}px`,
        color: style.color,
        stroke: '#0b0d10',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1)
      .setDepth(1_000_000)
      .setScale(0.7);
    this.scene.tweens.add({
      targets: label,
      scale: 1,
      duration: EFFECT_TIMING.damagePopMs,
      ease: 'Back.easeOut',
    });
    this.scene.tweens.add({
      targets: label,
      y: y - 36,
      alpha: 0,
      duration: EFFECT_TIMING.damageFloatMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        label.destroy();
      },
    });
  }

  /** Burst + ring at the hit point; `critical` widens and warms the tone. */
  impact(position: { x: number; y: number }, variant: EffectVariant): void {
    if (!this.burstsEnabled) {
      return;
    }
    const tone = EFFECT_TONES[variant];
    const critical = variant === 'critical';
    const reach = critical ? IMPACT_REACH.critical : IMPACT_REACH.normal;
    const flash = this.scene.add.graphics();
    flash.fillStyle(tone.ring, 0.55);
    flash.fillCircle(0, -16, 9);
    const burst = this.scene.add.graphics();
    burst.lineStyle(3, tone.burst, 0.95);
    for (let index = 0; index < 8; index += 1) {
      const angle = (Math.PI * 2 * index) / 8;
      burst.lineBetween(
        Math.cos(angle) * 7,
        Math.sin(angle) * 7 - 16,
        Math.cos(angle) * reach,
        Math.sin(angle) * reach - 16,
      );
    }
    const ring = this.scene.add.graphics();
    ring.lineStyle(2, tone.ring, 0.8);
    ring.strokeEllipse(0, -16, 30, 14);

    const container = this.scene.add
      .container(position.x, position.y, [flash, ring, burst])
      .setDepth(position.y + 50_000);
    this.impacts.push({
      x: position.x,
      y: position.y,
      expiresAt: this.scene.time.now + EFFECT_TIMING.impactMs,
    });
    this.scene.tweens.add({
      targets: container,
      scaleX: critical ? 1.8 : 1.5,
      scaleY: critical ? 1.8 : 1.5,
      alpha: 0,
      duration: EFFECT_TIMING.impactMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        container.destroy(true);
      },
    });
  }

  /** A crescent arc in the attack direction; the server owns whether it lands. */
  slash(
    from: { x: number; y: number },
    to: { x: number; y: number },
    variant: EffectVariant,
  ): void {
    if (!this.burstsEnabled) {
      return;
    }
    if (from.x === to.x && from.y === to.y) {
      return;
    }
    const tone = EFFECT_TONES[variant];
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const arc = this.scene.add.graphics().setDepth(from.y + 50_000);
    arc.setPosition(from.x, from.y - 18);
    arc.lineStyle(2, tone.arc, 0.6);
    arc.beginPath();
    arc.arc(0, 0, 24, angle - 0.95, angle + 0.95, false);
    arc.strokePath();
    arc.lineStyle(1, 0xffffff, 0.3);
    arc.beginPath();
    arc.arc(0, 0, 20, angle - 0.8, angle + 0.8, false);
    arc.strokePath();
    this.scene.tweens.add({
      targets: arc,
      alpha: 0,
      scaleX: 1.18,
      scaleY: 1.18,
      duration: EFFECT_TIMING.slashMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        arc.destroy();
      },
    });
  }

  /** Skill tracer: a link to the target, or a ring when cast on self. */
  skillLink(from: { x: number; y: number }, to: { x: number; y: number }): void {
    if (!this.burstsEnabled) {
      return;
    }
    const effect = this.scene.add.graphics().setDepth(999_999);
    if (from.x === to.x && from.y === to.y) {
      effect.lineStyle(2, 0x8fd08a, 0.9);
      effect.strokeEllipse(to.x, to.y - 16, 46, 46);
    } else {
      effect.lineStyle(2, 0xffb347, 0.9);
      effect.lineBetween(from.x, from.y - 18, to.x, to.y - 18);
      effect.fillStyle(0xffb347, 0.9);
      effect.fillCircle(to.x, to.y - 18, 4);
    }
    this.scene.tweens.add({
      targets: effect,
      alpha: 0,
      duration: 220,
      onComplete: () => {
        effect.destroy();
      },
    });
  }

  death(position: { x: number; y: number }): void {
    this.impact({ x: position.x, y: position.y - 10 }, 'physical');
  }

  /** Test-only readback: bursts still on screen, in world coordinates. */
  activeImpacts(now: number): ImpactView[] {
    return this.impacts
      .filter((impact) => impact.expiresAt > now)
      .map((impact) => ({
        x: impact.x,
        y: impact.y,
        remainingMs: impact.expiresAt - now,
      }));
  }

  update(now: number): void {
    for (let index = this.impacts.length - 1; index >= 0; index -= 1) {
      const impact = this.impacts[index];
      if (impact === undefined || impact.expiresAt <= now) {
        this.impacts.splice(index, 1);
      }
    }
  }

  clear(): void {
    this.impacts.length = 0;
  }
}
