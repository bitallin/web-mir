import {
  auctionListingFee,
  auctionTax,
  type AuctionListingView,
  type AuctionSnapshot,
  type ItemView,
} from '@web-legend/contracts';
import { useState, type JSX } from 'react';

import { itemStatLine, qualityOf, QUALITY_LABELS } from '../lib/inventoryView';
import { ItemIcon } from './ItemIcon';

type AuctionTab = 'browse' | 'sell' | 'mine';

export type AuctionPanelProps = {
  npcName: string;
  snapshot: AuctionSnapshot | null;
  selfId: string;
  gold: number;
  items: readonly ItemView[];
  onClose: () => void;
  onSell: (itemId: string, price: number) => void;
  onBuy: (listingId: string) => void;
  onCancel: (listingId: string) => void;
  onClaim: (listingId: string) => void;
};

function auctionStatusLabel(listing: AuctionListingView): string {
  if (listing.status === 'sold') {
    return '已售出';
  }
  if (listing.status === 'cancelled') {
    return '已下架';
  }
  if (listing.status === 'expired') {
    return listing.claimedAt === undefined ? '已到期' : '已取回';
  }
  return '在售';
}

function remainingLabel(expiresAt: number, serverTime: number): string {
  const hours = Math.ceil((expiresAt - serverTime) / 3_600_000);
  if (hours <= 0) {
    return '已到期';
  }
  if (hours < 24) {
    return `剩余 ${String(hours)} 小时`;
  }
  return `剩余 ${String(Math.ceil(hours / 24))} 天`;
}

/**
 * Town auction house panel (ADR-062). It only renders the server snapshot and
 * submits intents; every fee, sale and item move is settled by the room.
 */
export function AuctionPanel({
  npcName,
  snapshot,
  selfId,
  gold,
  items,
  onClose,
  onSell,
  onBuy,
  onCancel,
  onClaim,
}: AuctionPanelProps): JSX.Element {
  const [tab, setTab] = useState<AuctionTab>('browse');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const rule = snapshot?.rule;
  const now = snapshot?.serverTime ?? Date.now();
  const sellable = items.filter((item) => item.tradeable !== false);

  return (
    <aside
      className="hud shop-panel auction-panel"
      data-testid="auction-panel"
      data-enabled={snapshot?.enabled === true ? 'true' : 'false'}
      aria-label="拍卖行"
    >
      <div className="panel-heading">
        <h2>{npcName}</h2>
        <span data-testid="auction-gold">金币 {gold}</span>
        <button type="button" className="panel-close" data-testid="auction-close" onClick={onClose}>
          关闭
        </button>
      </div>

      {snapshot === null ? (
        <p className="empty" data-testid="auction-loading">
          正在查询拍卖行…
        </p>
      ) : snapshot.enabled === false || rule === undefined ? (
        <p className="empty" data-testid="auction-disabled">
          拍卖行暂未开放
        </p>
      ) : (
        <>
          <p className="auction-rule" data-testid="auction-rule">
            上架手续费 {String(rule.listingFeePermille / 10)}%（最低 {String(rule.minListingFee)}{' '}
            金币）· 成交税 {String(rule.taxPermille / 10)}% · 最多 {String(rule.maxListings)} 件在售
          </p>

          <div className="shop-tabs">
            <button
              type="button"
              data-testid="auction-tab-browse"
              aria-pressed={tab === 'browse'}
              onClick={() => {
                setTab('browse');
              }}
            >
              购买
            </button>
            <button
              type="button"
              data-testid="auction-tab-sell"
              aria-pressed={tab === 'sell'}
              onClick={() => {
                setTab('sell');
              }}
            >
              上架
            </button>
            <button
              type="button"
              data-testid="auction-tab-mine"
              aria-pressed={tab === 'mine'}
              onClick={() => {
                setTab('mine');
              }}
            >
              我的
            </button>
          </div>

          {tab === 'browse' ? (
            <ul className="shop-list" data-testid="auction-listings">
              {snapshot.listings.map((listing) => {
                const own = listing.sellerId === selfId;
                return (
                  <li
                    key={listing.listingId}
                    className="shop-offer"
                    data-testid="auction-listing"
                    data-listing-id={listing.listingId}
                    data-template-id={listing.item.templateId}
                    data-price={listing.price}
                    data-own={own ? 'true' : 'false'}
                  >
                    <div className="shop-offer-main">
                      <ItemIcon
                        templateId={listing.item.templateId}
                        kind={listing.item.kind}
                        quality={qualityOf(listing.item)}
                      />
                      <div className="shop-offer-copy">
                        <strong>
                          {listing.item.name}
                          {qualityOf(listing.item) === 'rare' ? (
                            <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                          ) : null}
                          {listing.item.enhancementLevel !== undefined ? (
                            <em className="item-enhance-tag">
                              +{String(listing.item.enhancementLevel)}
                            </em>
                          ) : null}
                        </strong>
                        <span className="shop-offer-meta">
                          ×{String(listing.item.quantity)} · {itemStatLine(listing.item)}
                        </span>
                        <span className="shop-offer-level">
                          卖家 {listing.sellerName} · {remainingLabel(listing.expiresAt, now)}
                        </span>
                      </div>
                    </div>
                    <span className="shop-price">{listing.price} 金币</span>
                    <button
                      type="button"
                      data-testid="auction-buy"
                      disabled={own || gold < listing.price}
                      onClick={() => {
                        onBuy(listing.listingId);
                      }}
                    >
                      {own ? '自己的' : '买入'}
                    </button>
                  </li>
                );
              })}
              {snapshot.listings.length === 0 ? (
                <li className="empty">拍卖行暂时没有在售物品</li>
              ) : null}
            </ul>
          ) : null}

          {tab === 'sell' ? (
            <ul className="shop-list" data-testid="auction-sell-items">
              {sellable.map((item) => {
                const raw = prices[item.itemId] ?? '';
                const price = Number.parseInt(raw, 10);
                const valid = Number.isInteger(price) && price > 0;
                const fee = valid
                  ? auctionListingFee(price, rule.listingFeePermille, rule.minListingFee)
                  : 0;
                const feeTooHigh = valid && fee >= price;
                return (
                  <li
                    key={item.itemId}
                    className="shop-offer auction-sell-row"
                    data-testid="auction-sell-item"
                    data-item-id={item.itemId}
                    data-template-id={item.templateId}
                  >
                    <div className="shop-offer-main">
                      <ItemIcon
                        templateId={item.templateId}
                        kind={item.kind}
                        quality={qualityOf(item)}
                      />
                      <div className="shop-offer-copy">
                        <strong>
                          {item.name}
                          {qualityOf(item) === 'rare' ? (
                            <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                          ) : null}
                        </strong>
                        <span className="shop-offer-meta">
                          ×{String(item.quantity)} · {itemStatLine(item)}
                        </span>
                        {valid ? (
                          <span className="shop-offer-level" data-testid="auction-fee">
                            {feeTooHigh
                              ? '价格必须高于手续费'
                              : `手续费 ${String(fee)} 金币 · 售出后到手 ${String(
                                  price - auctionTax(price, rule.taxPermille),
                                )} 金币`}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <input
                      className="auction-price-input"
                      data-testid="auction-price"
                      inputMode="numeric"
                      placeholder="价格"
                      aria-label={`${item.name} 的拍卖价格`}
                      value={raw}
                      onChange={(event) => {
                        setPrices((previous) => ({
                          ...previous,
                          [item.itemId]: event.target.value.replace(/[^0-9]/gu, '').slice(0, 7),
                        }));
                      }}
                    />
                    <button
                      type="button"
                      data-testid="auction-sell"
                      disabled={!valid || feeTooHigh || gold < fee}
                      onClick={() => {
                        if (valid) {
                          onSell(item.itemId, price);
                        }
                      }}
                    >
                      上架
                    </button>
                  </li>
                );
              })}
              {sellable.length === 0 ? <li className="empty">背包里没有可拍卖的物品</li> : null}
            </ul>
          ) : null}

          {tab === 'mine' ? (
            <ul className="shop-list" data-testid="auction-mine">
              {snapshot.mine.map((listing) => (
                <li
                  key={listing.listingId}
                  className="shop-offer"
                  data-testid="auction-mine-listing"
                  data-listing-id={listing.listingId}
                  data-status={listing.status}
                >
                  <div className="shop-offer-main">
                    <ItemIcon
                      templateId={listing.item.templateId}
                      kind={listing.item.kind}
                      quality={qualityOf(listing.item)}
                    />
                    <div className="shop-offer-copy">
                      <strong>
                        {listing.item.name} ×{String(listing.item.quantity)}
                      </strong>
                      <span className="shop-offer-meta">
                        {listing.price} 金币 · {auctionStatusLabel(listing)}
                        {listing.buyerName === undefined ? '' : ` · 买家 ${listing.buyerName}`}
                      </span>
                      <span className="shop-offer-level">
                        {listing.status === 'active'
                          ? remainingLabel(listing.expiresAt, now)
                          : listing.status === 'sold'
                            ? `到手 ${String(listing.proceeds ?? 0)} 金币（税 ${String(
                                listing.tax ?? 0,
                              )}）`
                            : ''}
                      </span>
                    </div>
                  </div>
                  {listing.status === 'active' ? (
                    <button
                      type="button"
                      data-testid="auction-cancel"
                      onClick={() => {
                        onCancel(listing.listingId);
                      }}
                    >
                      下架
                    </button>
                  ) : null}
                  {listing.status === 'expired' && listing.claimedAt === undefined ? (
                    <button
                      type="button"
                      data-testid="auction-claim"
                      onClick={() => {
                        onClaim(listing.listingId);
                      }}
                    >
                      取回
                    </button>
                  ) : null}
                </li>
              ))}
              {snapshot.mine.length === 0 ? <li className="empty">你还没有上架记录</li> : null}
            </ul>
          ) : null}

          <p className="shop-hint">
            交易由服务器结算：物品先进入拍卖托管，成交后金币与物品同时更新，刷新或重登不会丢失。
          </p>
        </>
      )}
    </aside>
  );
}
