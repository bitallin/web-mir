import {
  AUCTION_BROWSE_CATEGORIES,
  AUCTION_BROWSE_SORTS,
  auctionListingFee,
  auctionMinimumBid,
  auctionTax,
  type AuctionBrowseCategory,
  type AuctionBrowseFilter,
  type AuctionBrowseSort,
  type AuctionListingView,
  type AuctionSnapshot,
  type ItemView,
} from '@web-legend/contracts';
import { useEffect, useState, type JSX } from 'react';

import { itemStatLine, qualityOf, QUALITY_LABELS } from '../lib/inventoryView';
import { ItemIcon } from './ItemIcon';

type AuctionTab = 'browse' | 'sell' | 'mine';

const CATEGORY_LABELS: Record<AuctionBrowseCategory, string> = {
  all: '全部',
  weapon: '武器',
  armor: '防具',
  consumable: '消耗品',
  material: '材料',
};

const SORT_LABELS: Record<AuctionBrowseSort, string> = {
  newest: '最新上架',
  price_asc: '价格从低到高',
  price_desc: '价格从高到低',
};

export type AuctionPanelProps = {
  npcName: string;
  snapshot: AuctionSnapshot | null;
  selfId: string;
  gold: number;
  items: readonly ItemView[];
  onClose: () => void;
  onBrowse: (filter: AuctionBrowseFilter) => void;
  onSell: (itemId: string, price: number) => void;
  onBuy: (listingId: string) => void;
  onBid: (listingId: string, amount: number) => void;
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
 * Town auction house panel (ADR-061). It only renders the server snapshot and
 * submits intents; every fee, sale and item move is settled by the room.
 */
export function AuctionPanel({
  npcName,
  snapshot,
  selfId,
  gold,
  items,
  onClose,
  onBrowse,
  onSell,
  onBuy,
  onBid,
  onCancel,
  onClaim,
}: AuctionPanelProps): JSX.Element {
  const [tab, setTab] = useState<AuctionTab>('browse');
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [bidDrafts, setBidDrafts] = useState<Record<string, string>>({});
  const [searchDraft, setSearchDraft] = useState('');
  const rule = snapshot?.rule;
  const now = snapshot?.serverTime ?? Date.now();
  const sellable = items.filter((item) => item.tradeable !== false);
  const browse = snapshot?.browse;
  const category = browse?.category ?? 'all';
  const sort = browse?.sort ?? 'newest';
  const page = browse?.page ?? 1;
  const pageSize = browse?.pageSize ?? 20;
  const total = browse?.total ?? snapshot?.listings.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  // A fresh server echo is the source of truth for the applied search; type
  // ahead in the input until the player submits it.
  useEffect(() => {
    setSearchDraft(browse?.search ?? '');
  }, [browse?.search]);

  const applyBrowse = (next: AuctionBrowseFilter): void => {
    onBrowse({
      ...(next.search === undefined || next.search.length === 0 ? {} : { search: next.search }),
      category: next.category ?? category,
      sort: next.sort ?? sort,
      page: next.page ?? 1,
    });
  };

  return (
    <aside
      className="hud shop-panel auction-panel"
      data-testid="auction-panel"
      data-enabled={snapshot?.enabled === true ? 'true' : 'false'}
      data-browse-category={category}
      data-browse-sort={sort}
      data-browse-page={page}
      data-browse-total={total}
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
            <>
              <form
                className="auction-search"
                data-testid="auction-search-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  applyBrowse({ search: searchDraft.trim(), category, sort, page: 1 });
                }}
              >
                <input
                  data-testid="auction-search-input"
                  aria-label="搜索拍卖物品"
                  placeholder="搜索物品名称"
                  maxLength={32}
                  value={searchDraft}
                  onChange={(event) => {
                    setSearchDraft(event.target.value);
                  }}
                />
                <button type="submit" data-testid="auction-search-submit">
                  搜索
                </button>
                {browse?.search === undefined ? null : (
                  <button
                    type="button"
                    data-testid="auction-search-clear"
                    onClick={() => {
                      setSearchDraft('');
                      applyBrowse({ search: undefined, category, sort, page: 1 });
                    }}
                  >
                    清除
                  </button>
                )}
              </form>
              <div className="auction-filters" data-testid="auction-categories">
                {AUCTION_BROWSE_CATEGORIES.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    data-testid="auction-category"
                    data-category={entry}
                    aria-pressed={category === entry}
                    onClick={() => {
                      applyBrowse({ search: browse?.search, category: entry, sort, page: 1 });
                    }}
                  >
                    {CATEGORY_LABELS[entry]}
                  </button>
                ))}
              </div>
              <div className="auction-filters auction-sort-row">
                <label>
                  排序{' '}
                  <select
                    data-testid="auction-sort"
                    value={sort}
                    onChange={(event) => {
                      applyBrowse({
                        search: browse?.search,
                        category,
                        sort: event.target.value as AuctionBrowseSort,
                        page: 1,
                      });
                    }}
                  >
                    {AUCTION_BROWSE_SORTS.map((entry) => (
                      <option key={entry} value={entry}>
                        {SORT_LABELS[entry]}
                      </option>
                    ))}
                  </select>
                </label>
                <span data-testid="auction-total">共 {total} 件在售</span>
              </div>
              <ul className="shop-list" data-testid="auction-listings">
                {snapshot.listings.map((listing) => {
                  const own = listing.sellerId === selfId;
                  const minimum = auctionMinimumBid(listing.bidAmount);
                  const leading = listing.highestBidderId === selfId;
                  const draft = bidDrafts[listing.listingId] ?? '';
                  const amount = Number.parseInt(draft, 10);
                  const bidValid =
                    Number.isInteger(amount) &&
                    amount >= minimum &&
                    amount < listing.price &&
                    gold >= amount;
                  return (
                    <li
                      key={listing.listingId}
                      className="shop-offer"
                      data-testid="auction-listing"
                      data-listing-id={listing.listingId}
                      data-template-id={listing.item.templateId}
                      data-price={listing.price}
                      data-bid-amount={
                        listing.bidAmount === undefined ? '' : String(listing.bidAmount)
                      }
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
                      {listing.bidAmount === undefined ? (
                        <span className="shop-price">{listing.price} 金币</span>
                      ) : (
                        <span className="shop-price auction-bid-price">
                          当前 {listing.bidAmount} 金币
                          <em className="auction-bid-note">一口价 {listing.price}</em>
                        </span>
                      )}
                      {own ? (
                        <button type="button" data-testid="auction-buy" disabled>
                          自己的
                        </button>
                      ) : (
                        <span className="auction-bid-controls">
                          <input
                            className="auction-price-input"
                            data-testid="auction-bid-amount"
                            inputMode="numeric"
                            aria-label={`${listing.item.name} 的出价`}
                            placeholder={`≥ ${String(minimum)}`}
                            value={draft}
                            onChange={(event) => {
                              setBidDrafts((previous) => ({
                                ...previous,
                                [listing.listingId]: event.target.value
                                  .replace(/[^0-9]/gu, '')
                                  .slice(0, 7),
                              }));
                            }}
                          />
                          <button
                            type="button"
                            data-testid="auction-bid"
                            disabled={!bidValid || leading}
                            onClick={() => {
                              if (bidValid) {
                                onBid(listing.listingId, amount);
                              }
                            }}
                          >
                            {leading ? '领先' : '出价'}
                          </button>
                          <button
                            type="button"
                            data-testid="auction-buy"
                            disabled={gold < listing.price}
                            onClick={() => {
                              onBuy(listing.listingId);
                            }}
                          >
                            买入
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
                {snapshot.listings.length === 0 ? (
                  <li className="empty">
                    {browse?.search === undefined && category === 'all'
                      ? '拍卖行暂时没有在售物品'
                      : '没有匹配的物品'}
                  </li>
                ) : null}
              </ul>
              <div className="auction-pager">
                <button
                  type="button"
                  data-testid="auction-prev"
                  disabled={page <= 1}
                  onClick={() => {
                    applyBrowse({ search: browse?.search, category, sort, page: page - 1 });
                  }}
                >
                  上一页
                </button>
                <span data-testid="auction-page">
                  第 {page} / {pages} 页
                </span>
                <button
                  type="button"
                  data-testid="auction-next"
                  disabled={page >= pages}
                  onClick={() => {
                    applyBrowse({ search: browse?.search, category, sort, page: page + 1 });
                  }}
                >
                  下一页
                </button>
              </div>
            </>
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
                        {listing.bidAmount === undefined
                          ? ''
                          : ` · 最高出价 ${String(listing.bidAmount)}`}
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
                  {listing.status === 'expired' &&
                  listing.claimedAt === undefined &&
                  listing.bidAmount === undefined ? (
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
                  {listing.status === 'expired' &&
                  listing.claimedAt === undefined &&
                  listing.bidAmount !== undefined ? (
                    <span className="auction-bid-note">到期结算中</span>
                  ) : null}
                </li>
              ))}
              {snapshot.mine.length === 0 ? <li className="empty">你还没有上架记录</li> : null}
            </ul>
          ) : null}

          {tab === 'mine' ? (
            <>
              <h3 className="auction-subhead">我的竞价</h3>
              <ul className="shop-list" data-testid="auction-biddings">
                {(snapshot.biddings ?? []).map((listing) => (
                  <li
                    key={listing.listingId}
                    className="shop-offer"
                    data-testid="auction-bidding"
                    data-listing-id={listing.listingId}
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
                          出价 {String(listing.bidAmount ?? 0)} 金币 · 领先
                        </span>
                        <span className="shop-offer-level">
                          卖家 {listing.sellerName} · {remainingLabel(listing.expiresAt, now)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
                {(snapshot.biddings ?? []).length === 0 ? (
                  <li className="empty">还没有出价中的物品</li>
                ) : null}
              </ul>
            </>
          ) : null}

          <p className="shop-hint">
            交易由服务器结算：出价金币立即托管，被超过、流拍或下架都会退回；到期后买家收到物品、卖家收到税后金币（均到邮箱）。
          </p>
        </>
      )}
    </aside>
  );
}
