import Phaser from 'phaser';

import type { ImpactView } from '../worldBridge';
import type { PresentationSettings } from './settings';
import { VFX_KEYS, createVfxTextures } from './vfxTextures';

const DISPLAY_FONT = '"Noto Serif SC", "Songti SC", "SimSun", Georgia, serif';
const ADD = Phaser.BlendModes.ADD;

/**
 * Combat-number skins. A theme (or a future skill/VFX pack) replaces this
 * table; scenes never spell out damage colours or sizes themselves.
 */
export type DamageKind =
  'damage' | 'critical' | 'periodic' | 'absorb' | 'miss' | 'heal' | 'shield' | 'notice';

type TextStyle = { color: string; size: number };

export const DAMAGE_STYLES: Record<DamageKind, TextStyle> = {
  damage: { color: '#ffd2c4', size: 18 },
  critical: { color: '#ffb347', size: 24 },
  periodic: { color: '#d2b0ff', size: 17 },
  absorb: { color: '#9cc7ff', size: 15 },
  miss: { color: '#b9b3a6', size: 16 },
  heal: { color: '#9fe09a', size: 18 },
  shield: { color: '#9cc7ff', size: 16 },
  notice: { color: '#e5c15a', size: 16 },
};

export const EFFECT_TONES = {
  physical: { burst: 0xffe0a8, ring: 0xfff6e0, arc: 0xfff0c8 },
  critical: { burst: 0xffb347, ring: 0xfff6e0, arc: 0xffd27a },
  skill: { burst: 0xffd27a, ring: 0xfff6e0, arc: 0xffd27a },
} as const;

export type EffectVariant = keyof typeof EFFECT_TONES;

export const EFFECT_TIMING = {
  damageFloatMs: 780,
  damagePopMs: 90,
  impactMs: 620,
  slashMs: 260,
} as const;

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
    createVfxTextures(scene);
  }

  /** Damage numbers always render: they carry information, not decoration. */
  text(x: number, y: number, text: string, kind: DamageKind): void {
    const style = DAMAGE_STYLES[kind];
    const critical = kind === 'critical';
    const label = this.scene.add
      .text(x + Phaser.Math.Between(-6, 6), y, text, {
        fontFamily: DISPLAY_FONT,
        fontSize: `${String(style.size)}px`,
        color: style.color,
        stroke: '#160d09',
        strokeThickness: critical ? 6 : 5,
        shadow: { offsetX: 0, offsetY: 2, color: 'rgba(0,0,0,0.7)', blur: 4, fill: true },
      })
      .setOrigin(0.5, 1)
      .setDepth(1_000_000)
      .setScale(critical ? 0.55 : 0.7);
    this.scene.tweens.add({
      targets: label,
      scale: critical ? 1.2 : 1,
      duration: EFFECT_TIMING.damagePopMs,
      ease: 'Back.easeOut',
    });
    this.scene.tweens.add({
      targets: label,
      y: y - (critical ? 44 : 34),
      alpha: 0,
      duration: EFFECT_TIMING.damageFloatMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        label.destroy();
      },
    });
  }

  /** Burst + shockwave + sparks at the hit point. */
  impact(position: { x: number; y: number }, variant: EffectVariant): void {
    if (!this.burstsEnabled) {
      return;
    }
    const tone = EFFECT_TONES[variant];
    const critical = variant === 'critical';
    const y = position.y - 18;

    const core = this.scene.add
      .image(position.x, y, VFX_KEYS.impact)
      .setBlendMode(ADD)
      .setTint(tone.burst)
      .setScale(critical ? 0.7 : 0.42)
      .setAlpha(0.88)
      .setDepth(position.y + 50_000);
    this.scene.tweens.add({
      targets: core,
      scale: critical ? 1.25 : 0.92,
      alpha: 0,
      duration: EFFECT_TIMING.impactMs * 0.55,
      ease: 'Quad.easeOut',
      onComplete: () => {
        core.destroy();
      },
    });

    const ring = this.scene.add
      .image(position.x, y + 6, VFX_KEYS.ring)
      .setBlendMode(ADD)
      .setTint(tone.ring)
      .setScale(critical ? 0.5 : 0.32)
      .setAlpha(0.7)
      .setDepth(position.y + 49_000);
    this.scene.tweens.add({
      targets: ring,
      scale: critical ? 1.35 : 1.05,
      alpha: 0,
      duration: EFFECT_TIMING.impactMs,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        ring.destroy();
      },
    });

    const sparks = critical ? 9 : 5;
    for (let index = 0; index < sparks; index += 1) {
      const angle = Phaser.Math.FloatBetween(-Math.PI, Math.PI);
      const distance = Phaser.Math.Between(critical ? 20 : 14, critical ? 38 : 26);
      const spark = this.scene.add
        .image(position.x, y, VFX_KEYS.spark)
        .setBlendMode(ADD)
        .setTint(tone.burst)
        .setScale(Phaser.Math.FloatBetween(0.1, 0.18))
        .setAngle(Phaser.Math.Between(0, 360))
        .setDepth(position.y + 50_100);
      this.scene.tweens.add({
        targets: spark,
        x: position.x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance * 0.55 - 8,
        scale: 0,
        alpha: 0,
        duration: Phaser.Math.Between(260, 420),
        ease: 'Quad.easeOut',
        onComplete: () => {
          spark.destroy();
        },
      });
    }

    this.impacts.push({
      x: position.x,
      y: position.y,
      expiresAt: this.scene.time.now + EFFECT_TIMING.impactMs,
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
    const originX = from.x + Math.cos(angle) * 12;
    const originY = from.y - 24 + Math.sin(angle) * 8;

    const arc = this.scene.add
      .image(originX, originY, VFX_KEYS.slash)
      .setBlendMode(ADD)
      .setTint(tone.arc)
      .setRotation(angle)
      .setScale(0.75)
      .setAlpha(0.95)
      .setDepth(from.y + 50_000);
    this.scene.tweens.add({
      targets: arc,
      scale: 1.35,
      alpha: 0,
      duration: EFFECT_TIMING.slashMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        arc.destroy();
      },
    });

    // A brief offset copy suggests motion blur without a shader.
    const trail = this.scene.add
      .image(originX, originY, VFX_KEYS.slash)
      .setBlendMode(ADD)
      .setTint(tone.burst)
      .setRotation(angle - 0.28)
      .setScale(0.6)
      .setAlpha(0.55)
      .setDepth(from.y + 49_900);
    this.scene.tweens.add({
      targets: trail,
      scale: 1.1,
      alpha: 0,
      duration: EFFECT_TIMING.slashMs + 90,
      ease: 'Quad.easeOut',
      onComplete: () => {
        trail.destroy();
      },
    });
  }

  /** Skill tracer: a glowing orb that travels to the target, or a self ring. */
  skillLink(from: { x: number; y: number }, to: { x: number; y: number }): void {
    if (!this.burstsEnabled) {
      return;
    }
    if (from.x === to.x && from.y === to.y) {
      const ring = this.scene.add
        .image(to.x, to.y - 20, VFX_KEYS.ring)
        .setBlendMode(ADD)
        .setTint(0x9fe0a8)
        .setScale(0.4)
        .setAlpha(0.9)
        .setDepth(to.y + 50_000);
      this.scene.tweens.add({
        targets: ring,
        scale: 1.4,
        alpha: 0,
        duration: 380,
        onComplete: () => {
          ring.destroy();
        },
      });
      return;
    }
    const orb = this.scene.add
      .image(from.x, from.y - 22, VFX_KEYS.glow)
      .setBlendMode(ADD)
      .setTint(0xffc65a)
      .setScale(0.35)
      .setDepth(to.y + 50_000);
    this.scene.tweens.add({
      targets: orb,
      x: to.x,
      y: to.y - 22,
      duration: 180,
      ease: 'Quad.easeIn',
      onComplete: () => {
        orb.destroy();
      },
    });
  }

  death(position: { x: number; y: number }): void {
    if (!this.burstsEnabled) {
      return;
    }
    const puff = this.scene.add
      .image(position.x, position.y - 12, VFX_KEYS.dust)
      .setTint(0x8a7f6a)
      .setScale(0.5)
      .setAlpha(0.55)
      .setDepth(position.y + 40_000);
    this.scene.tweens.add({
      targets: puff,
      scale: 1.5,
      alpha: 0,
      duration: 520,
      ease: 'Quad.easeOut',
      onComplete: () => {
        puff.destroy();
      },
    });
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
