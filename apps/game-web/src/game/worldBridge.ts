import type {
  CharacterClip,
  CharacterLayerSlot,
  CombatEvent,
  CombatTargetChanged,
  CommandAck,
  LootClaimed,
  TilePoint,
} from '@web-legend/contracts';

import type { WorldSnapshot } from '../net/worldClient';
import type { ScreenPoint } from './projection';

export type SceneSnapshot = {
  snapshot: WorldSnapshot;
  selfId: string;
};

/** What the E2E diagnostics read back from a rendered player. */
export type PlayerAppearance = {
  textureKey: string;
  clip: CharacterClip;
  frame: string;
  /** Logical facing (0-7) currently rendered for this player. */
  facing: number;
  /** Atlas row resolved from the manifest's direction order. */
  row: number;
  /** Recent clip transitions, so a test need not catch a short one-shot. */
  history: CharacterClip[];
  /** Public appearance ids the server projected (ADR-072). */
  appearanceSet?: string;
  weaponAppearance?: string;
  /** Layered sprites in back-to-front order; absent for composed sheets. */
  layers?: { slot: CharacterLayerSlot; textureKey: string; frame: string }[];
};

/** What the E2E diagnostics read back from a rendered monster. */
export type MonsterAppearance = {
  textureKey: string;
  clip: CharacterClip;
  frame: string;
  facing: number;
  row: number;
  history: CharacterClip[];
};

/** A local impact burst currently drawn (hit feedback evidence). */
export type ImpactView = {
  x: number;
  y: number;
  remainingMs: number;
};

/** A monster attack warning currently drawn on the ground. */
export type TelegraphView = {
  monsterId: string;
  x: number;
  y: number;
  radiusTiles: number;
  remainingMs: number;
};

/** A pending arrival objective drawn in the world (TD-CLI-24). */
export type ReachMarkerView = {
  questId: string;
  title: string;
  tile: TilePoint;
  radiusTiles: number;
};

/** A world-space name plate after decluttering; used by E2E and diagnostics. */
export type WorldLabelView = {
  id: string;
  kind: 'player' | 'monster' | 'npc';
  text: string;
  visible: boolean;
  rect: { x: number; y: number; width: number; height: number };
};

/** The part of the Phaser scene the session layer is allowed to touch. */
export type WorldSceneHandle = {
  applySnapshot: (data: SceneSnapshot) => void;
  applyAck: (ack: CommandAck) => void;
  applyAutoAttackState: (state: CombatTargetChanged) => void;
  selfUnitPosition: () => { x: number; y: number } | null;
  selfServerPosition: () => { x: number; y: number } | null;
  applyCombatEvent: (event: CombatEvent) => void;
  showPotionHeal: (healedHp: number, healedMp: number) => void;
  playLootClaim: (claimed: LootClaimed) => void;
  screenPointForTile: (tile: TilePoint) => ScreenPoint;
  monsterScreenPoint: (monsterId: string) => ScreenPoint | null;
  monsterWorldPoint: (monsterId: string) => { x: number; y: number } | null;
  playerScreenPoint: (playerId: string) => ScreenPoint | null;
  playerAppearance: (playerId: string) => PlayerAppearance | null;
  monsterAppearance: (monsterId: string) => MonsterAppearance | null;
  activeTelegraphs: () => TelegraphView[];
  activeImpacts: () => ImpactView[];
  npcScreenPoint: (npcId: string) => ScreenPoint | null;
  lootScreenPoint: (dropId: string) => ScreenPoint | null;
  lootIconFrame: (dropId: string) => number | null;
  setQuestMarkers: (markers: readonly ReachMarkerView[]) => void;
  questMarkerScreenPoint: (questId: string) => ScreenPoint | null;
  questMarkers: () => ReachMarkerView[];
  setPartyMembers: (memberIds: readonly string[]) => void;
  partyMarkerIds: () => string[];
  labels: () => WorldLabelView[];
  selectEntity: (entityId: string) => void;
  restart: () => void;
};

/**
 * Decouples the Phaser scene lifecycle from the network/session lifecycle.
 * A scene that restarts re-attaches and receives the latest snapshot.
 */
export class WorldBridge {
  private scene: WorldSceneHandle | null = null;
  private latestSnapshot: SceneSnapshot | null = null;
  private latestQuestMarkers: readonly ReachMarkerView[] = [];
  private latestPartyMembers: readonly string[] = [];
  private attachCount = 0;

  onMoveRequest: ((tile: TilePoint) => void) | null = null;
  onStopRequest: (() => void) | null = null;
  onAttackRequest: ((targetId: string) => void) | null = null;
  onSkillRequest: ((skillId: string, targetId: string) => void) | null = null;
  onTargetChange: ((targetId: string | null) => void) | null = null;
  onPickupRequest: ((dropId: string) => void) | null = null;
  onNpcInteract: ((npcId: string) => void) | null = null;

  attach(scene: WorldSceneHandle): void {
    this.scene = scene;
    this.attachCount += 1;
    if (this.latestSnapshot !== null) {
      scene.applySnapshot(this.latestSnapshot);
    }
    scene.setQuestMarkers(this.latestQuestMarkers);
    scene.setPartyMembers(this.latestPartyMembers);
  }

  detach(scene: WorldSceneHandle): void {
    if (this.scene === scene) {
      this.scene = null;
    }
  }

  /** Drops the last snapshot when the map instance changes. */
  reset(): void {
    this.latestSnapshot = null;
    this.latestQuestMarkers = [];
    this.latestPartyMembers = [];
  }

  pushSnapshot(data: SceneSnapshot): void {
    this.latestSnapshot = data;
    this.scene?.applySnapshot(data);
  }

  pushAck(ack: CommandAck): void {
    this.scene?.applyAck(ack);
  }

  applyCombatTargetChanged(state: CombatTargetChanged): void {
    this.scene?.applyAutoAttackState(state);
  }

  selfUnitPosition(): { x: number; y: number } | null {
    return this.scene?.selfUnitPosition() ?? null;
  }

  selfServerPosition(): { x: number; y: number } | null {
    return this.scene?.selfServerPosition() ?? null;
  }

  pushCombatEvent(event: CombatEvent): void {
    this.scene?.applyCombatEvent(event);
  }

  showPotionHeal(healedHp: number, healedMp: number): void {
    this.scene?.showPotionHeal(healedHp, healedMp);
  }

  playLootClaim(claimed: LootClaimed): void {
    this.scene?.playLootClaim(claimed);
  }

  requestMove(tile: TilePoint): void {
    this.onMoveRequest?.(tile);
  }

  requestStop(): void {
    this.onStopRequest?.();
  }

  requestAttack(targetId: string): void {
    this.onAttackRequest?.(targetId);
  }

  requestSkill(skillId: string, targetId: string): void {
    this.onSkillRequest?.(skillId, targetId);
  }

  notifyTarget(targetId: string | null): void {
    this.onTargetChange?.(targetId);
  }

  requestPickup(dropId: string): void {
    this.onPickupRequest?.(dropId);
  }

  requestNpcInteraction(npcId: string): void {
    this.onNpcInteract?.(npcId);
  }

  screenPointForTile(tile: TilePoint): ScreenPoint | null {
    return this.scene?.screenPointForTile(tile) ?? null;
  }

  monsterScreenPoint(monsterId: string): ScreenPoint | null {
    return this.scene?.monsterScreenPoint(monsterId) ?? null;
  }

  monsterWorldPoint(monsterId: string): { x: number; y: number } | null {
    return this.scene?.monsterWorldPoint(monsterId) ?? null;
  }

  playerScreenPoint(playerId: string): ScreenPoint | null {
    return this.scene?.playerScreenPoint(playerId) ?? null;
  }

  playerAppearance(playerId: string): PlayerAppearance | null {
    return this.scene?.playerAppearance(playerId) ?? null;
  }

  monsterAppearance(monsterId: string): MonsterAppearance | null {
    return this.scene?.monsterAppearance(monsterId) ?? null;
  }

  activeTelegraphs(): TelegraphView[] {
    return this.scene?.activeTelegraphs() ?? [];
  }

  activeImpacts(): ImpactView[] {
    return this.scene?.activeImpacts() ?? [];
  }

  lootScreenPoint(dropId: string): ScreenPoint | null {
    return this.scene?.lootScreenPoint(dropId) ?? null;
  }

  lootIconFrame(dropId: string): number | null {
    return this.scene?.lootIconFrame(dropId) ?? null;
  }

  setQuestMarkers(markers: readonly ReachMarkerView[]): void {
    this.latestQuestMarkers = markers;
    this.scene?.setQuestMarkers(markers);
  }

  questMarkerScreenPoint(questId: string): ScreenPoint | null {
    return this.scene?.questMarkerScreenPoint(questId) ?? null;
  }

  questMarkers(): ReachMarkerView[] {
    return this.scene?.questMarkers() ?? [];
  }

  setPartyMembers(memberIds: readonly string[]): void {
    this.latestPartyMembers = [...memberIds];
    this.scene?.setPartyMembers(this.latestPartyMembers);
  }

  partyMarkerIds(): string[] {
    return this.scene?.partyMarkerIds() ?? [];
  }

  labels(): WorldLabelView[] {
    return this.scene?.labels() ?? [];
  }

  npcScreenPoint(npcId: string): ScreenPoint | null {
    return this.scene?.npcScreenPoint(npcId) ?? null;
  }

  selectTarget(entityId: string): void {
    this.scene?.selectEntity(entityId);
  }

  sceneGeneration(): number {
    return this.attachCount;
  }

  restartScene(): boolean {
    if (this.scene === null) {
      return false;
    }
    this.scene.restart();
    return true;
  }
}
