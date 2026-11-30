import { z } from 'zod';

import { tilePointSchema } from './map';

/** Both sides read positions as integer sub-tile units. */
export const TILE_UNITS = 1000 as const;
export const DEFAULT_TICK_HZ = 20 as const;
/**
 * State patches run at the simulation rate in phase 3. The architecture's
 * initial 10Hz value left too little margin for the 250ms visibility gate once
 * AOI views encode per client; phase 8 re-evaluates bandwidth at 30/50 players.
 */
export const DEFAULT_PATCH_RATE_MS = 50 as const;
export const PLAYER_SPEED_UNITS_PER_SECOND = 4_000 as const;

export const CLIENT_MESSAGES = {
  moveTo: 'move.to',
  moveStop: 'move.stop',
  chatSend: 'chat.send',
  combatBasicAttack: 'combat.basicAttack',
  combatEngage: 'combat.engage',
  combatAutoAttackStart: 'combat.autoAttack.start',
  combatAutoAttackStop: 'combat.autoAttack.stop',
  combatAutoPotion: 'combat.autoPotion',
  skillCast: 'skill.cast',
  lootPickup: 'loot.pickup',
  inventoryEquip: 'inventory.equip',
  inventoryUnequip: 'inventory.unequip',
  inventoryUse: 'inventory.use',
  inventoryEnhance: 'inventory.enhance',
  shopBuy: 'shop.buy',
  shopSell: 'shop.sell',
  auctionBrowse: 'auction.browse',
  auctionSell: 'auction.sell',
  auctionBuy: 'auction.buy',
  auctionBid: 'auction.bid',
  auctionCancel: 'auction.cancel',
  auctionClaim: 'auction.claim',
  mailList: 'mail.list',
  mailRead: 'mail.read',
  mailClaim: 'mail.claim',
  mailDelete: 'mail.delete',
  mailSend: 'mail.send',
  questAccept: 'quest.accept',
  questClaim: 'quest.claim',
  questNavigate: 'quest.navigate',
  partyInvite: 'party.invite',
  partyAccept: 'party.accept',
  partyDecline: 'party.decline',
  partyLeave: 'party.leave',
  partyTransferLeader: 'party.transfer',
  partyKick: 'party.kick',
  friendRequest: 'friend.request',
  friendAccept: 'friend.accept',
  friendDecline: 'friend.decline',
  friendRemove: 'friend.remove',
  friendList: 'friend.list',
  guildCreate: 'guild.create',
  guildInvite: 'guild.invite',
  guildAccept: 'guild.accept',
  guildDecline: 'guild.decline',
  guildLeave: 'guild.leave',
  guildKick: 'guild.kick',
  guildDisband: 'guild.disband',
  guildList: 'guild.list',
  guildDirectory: 'guild.directory',
  guildApply: 'guild.apply',
  guildApplicationAccept: 'guild.apply.accept',
  guildApplicationDecline: 'guild.apply.decline',
  tradeInvite: 'trade.invite',
  tradeAccept: 'trade.accept',
  tradeDecline: 'trade.decline',
  tradeOffer: 'trade.offer',
  tradeLock: 'trade.lock',
  tradeCancel: 'trade.cancel',
  dungeonEnter: 'dungeon.enter',
  dungeonLeave: 'dungeon.leave',
  dungeonStatus: 'dungeon.status',
  rankingList: 'ranking.list',
} as const;

export const SERVER_MESSAGES = {
  commandAck: 'command.ack',
  commandRejected: 'command.rejected',
  chatMessage: 'chat.message',
  combatEvent: 'combat.event',
  combatProfile: 'combat.profile',
  combatTargetChanged: 'combat.target.changed',
  combatPotion: 'combat.potion',
  sessionTransfer: 'session.transfer',
  sessionKicked: 'session.kicked',
  systemNotice: 'system.notice',
  inventorySnapshot: 'inventory.snapshot',
  inventoryEnhancement: 'inventory.enhance.result',
  assetResult: 'asset.result',
  characterProgress: 'character.progress',
  characterLevelUp: 'character.levelUp',
  lootClaimed: 'loot.claimed',
  shopCatalog: 'shop.catalog',
  auctionSnapshot: 'auction.snapshot',
  mailSnapshot: 'mail.snapshot',
  questSnapshot: 'quest.snapshot',
  questUpdate: 'quest.update',
  questNavigation: 'quest.navigation',
  partySnapshot: 'party.snapshot',
  partyInvite: 'party.invite',
  friendSnapshot: 'friend.snapshot',
  friendPresence: 'friend.presence',
  friendRefresh: 'friend.refresh',
  guildSnapshot: 'guild.snapshot',
  guildInvite: 'guild.invite',
  guildPresence: 'guild.presence',
  guildRefresh: 'guild.refresh',
  guildDirectory: 'guild.directory',
  tradeInvite: 'trade.invite',
  tradeState: 'trade.state',
  dungeonSnapshot: 'dungeon.snapshot',
  rankingSnapshot: 'ranking.snapshot',
} as const;

/**
 * Logical facing. The first four values keep their pre-eight-direction
 * meaning so persisted rows still decode; diagonals are appended (4–7) for
 * movement, and the presentation layer maps them onto four-direction art
 * (architecture §7.2).
 */
export const FACING = {
  north: 0,
  east: 1,
  south: 2,
  west: 3,
  northEast: 4,
  southEast: 5,
  southWest: 6,
  northWest: 7,
} as const;

export type Facing = (typeof FACING)[keyof typeof FACING];

/** Facing for a movement delta; diagonals only when both axes change. */
export function facingFromDelta(deltaX: number, deltaY: number): Facing {
  if (deltaX !== 0 && deltaY !== 0) {
    if (deltaX > 0) {
      return deltaY < 0 ? FACING.northEast : FACING.southEast;
    }
    return deltaY < 0 ? FACING.northWest : FACING.southWest;
  }
  if (deltaX !== 0) {
    return deltaX > 0 ? FACING.east : FACING.west;
  }
  return deltaY > 0 ? FACING.south : FACING.north;
}

/**
 * Realtime join carries only a one-time ticket issued by the Control API.
 * Account, character and realm identity come from the server-side ticket row,
 * never from client-supplied fields (ADR-017).
 */
export const worldJoinOptionsSchema = z
  .object({
    protocolVersion: z.number().int().positive(),
    ticket: z
      .string()
      .min(32)
      .max(512)
      .regex(/^[A-Za-z0-9_-]+$/u, 'invalid ticket'),
  })
  .strict();

export type WorldJoinOptions = z.infer<typeof worldJoinOptionsSchema>;

export const moveToCommandSchema = z
  .object({
    protocolVersion: z.number().int().positive(),
    commandId: z.uuid(),
    clientSequence: z.number().int().min(0).max(2_147_483_647),
    targetTileX: z.number().int().min(0).max(1023),
    targetTileY: z.number().int().min(0).max(1023),
  })
  .strict();

export type MoveToCommand = z.infer<typeof moveToCommandSchema>;

/** Stops the current authoritative path; the server also ends auto-attack. */
export const moveStopCommandSchema = z
  .object({
    protocolVersion: z.number().int().positive(),
    commandId: z.uuid(),
    clientSequence: z.number().int().min(0).max(2_147_483_647),
  })
  .strict();

export type MoveStopCommand = z.infer<typeof moveStopCommandSchema>;

export const CHAT_MESSAGE_MAX_LENGTH = 120 as const;

/**
 * World chat reaches every connected player in the realm through the process
 * directory; map chat is the hosting room only; party and guild chat are routed
 * to members; whisper reaches one friend through whichever room hosts them
 * (ADR-046, ADR-048).
 */
export const CHAT_CHANNELS = ['map', 'world', 'party', 'guild', 'whisper'] as const;
export const chatChannelSchema = z.enum(CHAT_CHANNELS);
export type ChatChannel = z.infer<typeof chatChannelSchema>;

/**
 * A realm-wide channel is the easiest one to flood, so it has its own throttle
 * on top of the per-session chat bucket. The client uses the same value for its
 * local countdown; the server remains authoritative.
 */
export const WORLD_CHAT_COOLDOWN_MS = 10_000 as const;

/**
 * Chat is not an asset operation, but it still carries a client-generated id so
 * a duplicate delivery inside one session is dropped instead of being broadcast
 * twice.
 */
export const chatSendSchema = z
  .object({
    protocolVersion: z.number().int().positive(),
    clientMessageId: z.uuid(),
    /** Omitting the channel keeps old clients on map chat. */
    channel: chatChannelSchema.default('map'),
    /** Required for whisper and rejected on every other channel. */
    targetPlayerId: z.uuid().optional(),
    message: z
      .string()
      .min(1)
      .max(CHAT_MESSAGE_MAX_LENGTH)
      .refine((value) => value.trim().length > 0, 'message must not be blank')
      .refine(
        (value) =>
          [...value].every((character) => {
            const code = character.codePointAt(0) ?? 0;
            return code >= 0x20 && code !== 0x7f;
          }),
        { message: 'message contains control characters' },
      ),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.channel === 'whisper' && value.targetPlayerId === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['targetPlayerId'],
        message: 'whisper requires a target',
      });
    }
    if (value.channel !== 'whisper' && value.targetPlayerId !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['targetPlayerId'],
        message: 'only whisper may carry a target',
      });
    }
  });

export type ChatSend = z.infer<typeof chatSendSchema>;

export const chatMessageSchema = z
  .object({
    messageId: z.uuid(),
    playerId: z.uuid(),
    displayName: z.string().min(1).max(32),
    message: z.string().min(1).max(CHAT_MESSAGE_MAX_LENGTH),
    channel: chatChannelSchema,
    /** Present on whispers so both sides can label the conversation. */
    targetPlayerId: z.uuid().optional(),
    targetDisplayName: z.string().min(1).max(32).optional(),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type ChatMessage = z.infer<typeof chatMessageSchema>;

/**
 * Sent only after the server has persisted the character's new map and released
 * the old lease. The browser must fetch a fresh ticket and join the room for
 * `mapId`; it cannot choose the destination itself.
 */
export const sessionTransferSchema = z
  .object({
    mapId: z
      .string()
      .min(3)
      .max(32)
      .regex(/^[a-z][a-z0-9_]*$/),
    /**
     * Present when the destination is a dynamic room (a dungeon instance):
     * the client joins that exact room instead of matchmaking by map id.
     */
    roomId: z.string().min(1).max(64).optional(),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type SessionTransfer = z.infer<typeof sessionTransferSchema>;

/**
 * Sent immediately before an administrator disconnects a session. The client
 * shows the reason and does not automatically reconnect (ADR-022).
 */
export const sessionKickedSchema = z
  .object({
    reason: z.string().min(1).max(200),
    kind: z.enum(['kicked', 'banned']),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type SessionKicked = z.infer<typeof sessionKickedSchema>;

export const COMMAND_REJECTION_CODES = [
  'INVALID_PAYLOAD',
  'PROTOCOL_MISMATCH',
  'INVALID_SESSION',
  'STALE_SEQUENCE',
  'RATE_LIMITED',
  'INVALID_TARGET',
  'UNREACHABLE',
  'OUT_OF_RANGE',
  'COOLDOWN',
  'INSUFFICIENT_RESOURCE',
  'TARGET_DEAD',
  'PLAYER_DEAD',
  'ITEM_NOT_FOUND',
  'DROP_LOCKED',
  'INVENTORY_FULL',
  'ITEM_NOT_USABLE',
  'ITEM_NOT_EQUIPPABLE',
  'ITEM_NOT_ENHANCEABLE',
  'ENHANCEMENT_UNAVAILABLE',
  'ENHANCEMENT_MAXED',
  'ENHANCEMENT_MATERIALS_MISSING',
  'CLASS_RESTRICTED',
  'LEVEL_TOO_LOW',
  'SLOT_EMPTY',
  'NOT_OWNER',
  'DROP_EXPIRED',
  'ALREADY_CLAIMED',
  'SAFE_ZONE',
  'CHAT_BLOCKED',
  'SHOP_UNAVAILABLE',
  'INSUFFICIENT_GOLD',
  'INSUFFICIENT_HONOR',
  'CANNOT_SELL',
  'NOT_SOLD_HERE',
  'AUCTION_UNAVAILABLE',
  'AUCTION_ITEM_UNAVAILABLE',
  'AUCTION_LISTING_UNAVAILABLE',
  'AUCTION_PRICE_INVALID',
  'AUCTION_LIMIT_REACHED',
  'AUCTION_SELF_PURCHASE',
  'AUCTION_BID_SELF',
  'AUCTION_BID_TOO_LOW',
  'AUCTION_BID_ABOVE_PRICE',
  'AUCTION_BID_ALREADY_HIGHEST',
  'MAIL_UNAVAILABLE',
  'MAIL_NOT_FOUND',
  'MAIL_NOT_CLAIMED',
  'MAIL_RECIPIENT_NOT_FOUND',
  'MAIL_RECIPIENT_SELF',
  'MAIL_RECIPIENT_FULL',
  'MAIL_ITEM_UNAVAILABLE',
  'MAIL_EMPTY',
  'INVALID_QUANTITY',
  'QUEST_UNAVAILABLE',
  'QUEST_NOT_ACTIVE',
  'QUEST_NOT_COMPLETE',
  'QUEST_ITEMS_MISSING',
  'QUEST_ALREADY_CLAIMED',
  'PARTY_SELF',
  'PARTY_TARGET_UNAVAILABLE',
  'PARTY_TARGET_BUSY',
  'PARTY_ALREADY_IN_PARTY',
  'PARTY_FULL',
  'PARTY_INVITE_EXPIRED',
  'PARTY_NOT_IN_PARTY',
  'PARTY_NOT_LEADER',
  'PARTY_TARGET_NOT_MEMBER',
  'PARTY_TARGET_SELF',
  'FRIEND_SELF',
  'FRIEND_TARGET_NOT_FOUND',
  'FRIEND_ALREADY_FRIENDS',
  'FRIEND_REQUEST_PENDING',
  'FRIEND_REQUEST_NOT_FOUND',
  'FRIEND_NOT_FRIENDS',
  'CHAT_TARGET_UNAVAILABLE',
  'GUILD_NAME_TAKEN',
  'GUILD_ALREADY_IN_GUILD',
  'GUILD_NOT_IN_GUILD',
  'GUILD_LEVEL_TOO_LOW',
  'GUILD_NOT_LEADER',
  'GUILD_TARGET_SELF',
  'GUILD_TARGET_IN_GUILD',
  'GUILD_TARGET_UNAVAILABLE',
  'GUILD_FULL',
  'GUILD_INVITE_EXPIRED',
  'GUILD_NOT_FOUND',
  'GUILD_TARGET_NOT_MEMBER',
  'GUILD_APPLICATION_NOT_FOUND',
  'TRADE_SELF',
  'TRADE_ALREADY_TRADING',
  'TRADE_TARGET_UNAVAILABLE',
  'TRADE_TARGET_BUSY',
  'TRADE_INVITE_EXPIRED',
  'TRADE_NOT_FOUND',
  'TRADE_LOCKED',
  'TRADE_ITEM_UNAVAILABLE',
  'TRADE_OUT_OF_RANGE',
  'DUNGEON_PARTY_REQUIRED',
  'DUNGEON_PARTY_SIZE',
  'DUNGEON_NOT_LEADER',
  'DUNGEON_PARTY_NOT_READY',
  'DUNGEON_LEVEL_TOO_LOW',
  'DUNGEON_ALREADY_ACTIVE',
  'DUNGEON_UNAVAILABLE',
  'DUNGEON_NOT_IN_INSTANCE',
  'DUNGEON_DAILY_LIMIT',
  'SERVICE_UNAVAILABLE',
] as const;

export const commandRejectionCodeSchema = z.enum(COMMAND_REJECTION_CODES);
export type CommandRejectionCode = z.infer<typeof commandRejectionCodeSchema>;

export const COMMAND_REJECTION_MESSAGES: Record<CommandRejectionCode, string> = {
  INVALID_PAYLOAD: '消息格式不合法',
  PROTOCOL_MISMATCH: '客户端协议版本不匹配，请刷新',
  INVALID_SESSION: '会话无效，请重新连接',
  STALE_SEQUENCE: '指令序号过期',
  RATE_LIMITED: '操作过于频繁',
  INVALID_TARGET: '目标不可攻击',
  UNREACHABLE: '目标位置不可到达',
  OUT_OF_RANGE: '目标距离太远',
  COOLDOWN: '技能尚未就绪',
  INSUFFICIENT_RESOURCE: '法力不足',
  TARGET_DEAD: '目标已经死亡',
  PLAYER_DEAD: '角色已经倒下',
  ITEM_NOT_FOUND: '物品或掉落不存在',
  DROP_LOCKED: '物品仍在争夺保护中，请稍后再试',
  INVENTORY_FULL: '背包已满',
  ITEM_NOT_USABLE: '该物品现在无法使用',
  ITEM_NOT_EQUIPPABLE: '该物品不能装备',
  ITEM_NOT_ENHANCEABLE: '只有武器和护甲可以强化',
  ENHANCEMENT_UNAVAILABLE: '当前内容没有开放强化',
  ENHANCEMENT_MAXED: '该装备已经强化到最高等级',
  ENHANCEMENT_MATERIALS_MISSING: '强化材料不足',
  CLASS_RESTRICTED: '该物品不适合你的职业',
  LEVEL_TOO_LOW: '等级不足，无法使用该物品',
  SLOT_EMPTY: '该装备槽为空',
  NOT_OWNER: '该掉落暂不属于你',
  DROP_EXPIRED: '掉落已经消失',
  ALREADY_CLAIMED: '掉落已被拾取',
  SAFE_ZONE: '安全区内禁止攻击其他玩家',
  CHAT_BLOCKED: '消息包含不允许的内容',
  SHOP_UNAVAILABLE: '附近没有可交易的商人',
  INSUFFICIENT_GOLD: '金币不足',
  INSUFFICIENT_HONOR: '荣誉不足',
  CANNOT_SELL: '商人不会收购这件物品',
  NOT_SOLD_HERE: '商人不出售这件物品',
  AUCTION_UNAVAILABLE: '附近没有拍卖师，或拍卖行暂未开放',
  AUCTION_ITEM_UNAVAILABLE: '该物品已不在背包中，或不可拍卖',
  AUCTION_LISTING_UNAVAILABLE: '拍卖已结束或不存在',
  AUCTION_PRICE_INVALID: '拍卖价格不合法',
  AUCTION_LIMIT_REACHED: '上架数量已达上限，请先取回或等待售出',
  AUCTION_SELF_PURCHASE: '不能购买自己上架的物品',
  AUCTION_BID_SELF: '不能竞拍自己上架的物品',
  AUCTION_BID_TOO_LOW: '出价需高于当前最高价',
  AUCTION_BID_ABOVE_PRICE: '出价需低于一口价，可以直接买入',
  AUCTION_BID_ALREADY_HIGHEST: '你已经是最高出价',
  MAIL_UNAVAILABLE: '附近没有邮箱，请到主城邮箱旁领取',
  MAIL_NOT_FOUND: '邮件不存在或已删除',
  MAIL_NOT_CLAIMED: '请先领取附件和金币，再删除邮件',
  MAIL_RECIPIENT_NOT_FOUND: '找不到该角色',
  MAIL_RECIPIENT_SELF: '不能给自己寄信',
  MAIL_RECIPIENT_FULL: '对方邮箱已满，请稍后再寄',
  MAIL_ITEM_UNAVAILABLE: '该物品不在背包中，或不可寄送',
  MAIL_EMPTY: '请放入物品或金币后再寄出',
  INVALID_QUANTITY: '数量不合法',
  QUEST_UNAVAILABLE: '任务当前不可接取',
  QUEST_NOT_ACTIVE: '任务尚未接取',
  QUEST_NOT_COMPLETE: '任务目标尚未完成',
  QUEST_ITEMS_MISSING: '背包中的任务物品不足',
  QUEST_ALREADY_CLAIMED: '任务奖励已经领取',
  PARTY_SELF: '不能邀请自己组队',
  PARTY_TARGET_UNAVAILABLE: '对方不在附近或已经离线',
  PARTY_TARGET_BUSY: '对方已经在队伍中',
  PARTY_ALREADY_IN_PARTY: '你已经在队伍中',
  PARTY_FULL: '队伍人数已满',
  PARTY_INVITE_EXPIRED: '组队邀请已过期或不存在',
  PARTY_NOT_IN_PARTY: '你当前不在队伍中',
  PARTY_NOT_LEADER: '只有队长可以执行该操作',
  PARTY_TARGET_NOT_MEMBER: '对方不在你的队伍中',
  PARTY_TARGET_SELF: '不能对自己执行该操作',
  FRIEND_SELF: '不能添加自己为好友',
  FRIEND_TARGET_NOT_FOUND: '找不到该玩家',
  FRIEND_ALREADY_FRIENDS: '对方已经是你的好友',
  FRIEND_REQUEST_PENDING: '好友申请已经发送过了',
  FRIEND_REQUEST_NOT_FOUND: '好友申请不存在或已处理',
  FRIEND_NOT_FRIENDS: '对方不是你的好友',
  CHAT_TARGET_UNAVAILABLE: '对方不在线，或你们还不是好友',
  GUILD_NAME_TAKEN: '该行会名已被占用',
  GUILD_ALREADY_IN_GUILD: '你已经在行会中',
  GUILD_NOT_IN_GUILD: '你当前不在行会中',
  GUILD_LEVEL_TOO_LOW: '等级不足，无法创建行会',
  GUILD_NOT_LEADER: '只有会长可以执行该操作',
  GUILD_TARGET_SELF: '不能对自己执行该操作',
  GUILD_TARGET_IN_GUILD: '对方已经加入了行会',
  GUILD_TARGET_UNAVAILABLE: '对方不在线，或不在本区服',
  GUILD_FULL: '行会人数已满',
  GUILD_INVITE_EXPIRED: '行会邀请已过期或不存在',
  GUILD_NOT_FOUND: '行会不存在或已经解散',
  GUILD_TARGET_NOT_MEMBER: '对方不在你的行会中',
  GUILD_APPLICATION_NOT_FOUND: '入会申请不存在或已处理',
  TRADE_SELF: '不能和自己交易',
  TRADE_ALREADY_TRADING: '你已经在交易中',
  TRADE_TARGET_UNAVAILABLE: '对方不在附近，或已经离线',
  TRADE_TARGET_BUSY: '对方正在交易中',
  TRADE_INVITE_EXPIRED: '交易邀请已过期或不存在',
  TRADE_NOT_FOUND: '交易不存在或已经结束',
  TRADE_LOCKED: '报价已锁定，请先取消锁定',
  TRADE_ITEM_UNAVAILABLE: '该物品已不在背包中，或不可交易',
  TRADE_OUT_OF_RANGE: '双方距离太远，交易已取消',
  DUNGEON_PARTY_REQUIRED: '需要先组队并成为队长',
  DUNGEON_PARTY_SIZE: '队伍人数不符合副本要求',
  DUNGEON_NOT_LEADER: '只有队长可以开启副本',
  DUNGEON_PARTY_NOT_READY: '所有队员必须在大门附近、存活且在线',
  DUNGEON_LEVEL_TOO_LOW: '等级不足，无法进入该副本',
  DUNGEON_ALREADY_ACTIVE: '队伍已有进行中的副本',
  DUNGEON_UNAVAILABLE: '副本暂时无法开启，请稍后再试',
  DUNGEON_NOT_IN_INSTANCE: '你当前不在副本中',
  DUNGEON_DAILY_LIMIT: '有队员今日副本次数已用完，明天再来吧',
  SERVICE_UNAVAILABLE: '资产服务暂不可用，请稍后重试',
};

export const commandAckSchema = z
  .object({
    commandId: z.uuid(),
    clientSequence: z.number().int().nonnegative(),
    serverTime: z.number().nonnegative(),
    deduplicated: z.boolean(),
    /** Tile centers from the server's authoritative start position to the target, excluding the start. */
    path: z.array(tilePointSchema).max(4_096),
    speedUnitsPerSecond: z.number().int().positive(),
    startX: z.number().int().nonnegative(),
    startY: z.number().int().nonnegative(),
  })
  .strict();

export type CommandAck = z.infer<typeof commandAckSchema>;

export const commandRejectedSchema = z
  .object({
    commandId: z.uuid().optional(),
    clientSequence: z.number().int().nonnegative().optional(),
    code: commandRejectionCodeSchema,
    message: z.string().min(1),
    serverTime: z.number().nonnegative(),
    /** Present for COOLDOWN so the client can align its local countdown. */
    retryAfterMs: z.number().int().nonnegative().optional(),
  })
  .strict();

export type CommandRejected = z.infer<typeof commandRejectedSchema>;

export const systemNoticeSchema = z
  .object({
    kind: z.enum(['info', 'warning', 'error']),
    message: z.string().min(1).max(200),
    /** Info notices normally go to the log only; mail arrival asks for a toast. */
    toast: z.boolean().optional(),
    serverTime: z.number().nonnegative(),
  })
  .strict();

export type SystemNotice = z.infer<typeof systemNoticeSchema>;
