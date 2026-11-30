import Phaser from 'phaser';

/**
 * Procedural combat VFX textures drawn once at scene start. Keeping them as
 * cached textures (instead of per-hit Graphics) gives soft gradients and
 * additive blending at particle-friendly cost, and keeps the palette in one
 * file so a future VFX pack can swap these keys without touching the scene.
 */
export const VFX_KEYS = {
  slash: 'fx-slash',
  impact: 'fx-impact',
  ring: 'fx-ring',
  spark: 'fx-spark',
  glow: 'fx-glow',
  dust: 'fx-dust',
} as const;

const SIZE = 128;

function canvas(scene: Phaser.Scene, key: string): CanvasRenderingContext2D | null {
  if (scene.textures.exists(key)) {
    return null;
  }
  const texture = scene.textures.createCanvas(key, SIZE, SIZE);
  if (texture === null) {
    return null;
  }
  const context = texture.getContext();
  context.clearRect(0, 0, SIZE, SIZE);
  return context;
}

function refresh(scene: Phaser.Scene, key: string): void {
  const texture = scene.textures.get(key);
  if (texture instanceof Phaser.Textures.CanvasTexture) {
    texture.refresh();
  }
}

/** Tapered crescent that reads as a weapon arc. */
function drawSlash(context: CanvasRenderingContext2D): void {
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const radius = SIZE * 0.34;
  const segments = 72;
  context.lineCap = 'round';
  for (let index = 0; index < segments; index += 1) {
    const t = index / (segments - 1);
    const angle = -1.25 + t * 2.5;
    const weight = Math.sin(Math.PI * t);
    context.beginPath();
    context.strokeStyle = `rgba(255,255,255,${(weight ** 1.15).toFixed(3)})`;
    context.lineWidth = 3 + weight * 15;
    context.arc(cx, cy, radius, angle - 0.025, angle + 0.025);
    context.stroke();
  }
  // A hot inner line keeps the arc from reading as fog.
  for (let index = 0; index < segments; index += 1) {
    const t = index / (segments - 1);
    const angle = -1.15 + t * 2.3;
    const weight = Math.sin(Math.PI * t);
    context.beginPath();
    context.strokeStyle = `rgba(255,255,255,${(weight * 0.9).toFixed(3)})`;
    context.lineWidth = 2;
    context.arc(cx, cy, radius - 6, angle - 0.02, angle + 0.02);
    context.stroke();
  }
}

/** Radial burst with tapered spokes. */
function drawImpact(context: CanvasRenderingContext2D): void {
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const glow = context.createRadialGradient(cx, cy, 0, cx, cy, SIZE * 0.32);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = glow;
  context.fillRect(0, 0, SIZE, SIZE);

  const spokes = 10;
  for (let index = 0; index < spokes; index += 1) {
    const angle = (Math.PI * 2 * index) / spokes + (index % 2 === 0 ? 0.08 : -0.05);
    const length = SIZE * (index % 2 === 0 ? 0.46 : 0.32);
    const width = 5;
    context.save();
    context.translate(cx, cy);
    context.rotate(angle);
    const gradient = context.createLinearGradient(0, 0, length, 0);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.beginPath();
    context.moveTo(0, -width);
    context.lineTo(length, 0);
    context.lineTo(0, width);
    context.closePath();
    context.fill();
    context.restore();
  }
}

/** Expanding shockwave ring. */
function drawRing(context: CanvasRenderingContext2D): void {
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const radius = SIZE * 0.4;
  const gradient = context.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.65, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.strokeStyle = gradient;
  context.lineWidth = 10;
  context.beginPath();
  context.arc(cx, cy, radius, 0, Math.PI * 2);
  context.stroke();
}

/** Four-point spark used for debris. */
function drawSpark(context: CanvasRenderingContext2D): void {
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, SIZE * 0.28);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.beginPath();
  context.moveTo(cx, cy - SIZE * 0.3);
  context.lineTo(cx + SIZE * 0.05, cy);
  context.lineTo(cx, cy + SIZE * 0.3);
  context.lineTo(cx - SIZE * 0.05, cy);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(cx - SIZE * 0.3, cy);
  context.lineTo(cx, cy + SIZE * 0.05);
  context.lineTo(cx + SIZE * 0.3, cy);
  context.lineTo(cx, cy - SIZE * 0.05);
  context.closePath();
  context.fill();
}

function drawGlow(context: CanvasRenderingContext2D): void {
  const cx = SIZE / 2;
  const gradient = context.createRadialGradient(cx, cx, 0, cx, cx, SIZE * 0.5);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.32)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, SIZE, SIZE);
}

export function createVfxTextures(scene: Phaser.Scene): void {
  const slash = canvas(scene, VFX_KEYS.slash);
  if (slash !== null) {
    drawSlash(slash);
    refresh(scene, VFX_KEYS.slash);
  }
  const impact = canvas(scene, VFX_KEYS.impact);
  if (impact !== null) {
    drawImpact(impact);
    refresh(scene, VFX_KEYS.impact);
  }
  const ring = canvas(scene, VFX_KEYS.ring);
  if (ring !== null) {
    drawRing(ring);
    refresh(scene, VFX_KEYS.ring);
  }
  const spark = canvas(scene, VFX_KEYS.spark);
  if (spark !== null) {
    drawSpark(spark);
    refresh(scene, VFX_KEYS.spark);
  }
  const glow = canvas(scene, VFX_KEYS.glow);
  if (glow !== null) {
    drawGlow(glow);
    refresh(scene, VFX_KEYS.glow);
  }
  const dust = canvas(scene, VFX_KEYS.dust);
  if (dust !== null) {
    drawGlow(dust);
    refresh(scene, VFX_KEYS.dust);
  }
}
