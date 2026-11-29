import {
  MAIL_MAX_ATTACHMENTS,
  MAIL_MAX_GOLD,
  type ItemView,
  type MailMessageView,
  type MailSnapshot,
} from '@web-legend/contracts';
import { useEffect, useState, type JSX } from 'react';

import { itemStatLine, qualityOf, QUALITY_LABELS } from '../lib/inventoryView';
import { ItemIcon } from './ItemIcon';

type MailTab = 'inbox' | 'compose';

export type MailSendFields = {
  recipientName: string;
  subject?: string;
  body?: string;
  gold: number;
  itemIds: string[];
};

export type MailPanelProps = {
  npcName: string;
  snapshot: MailSnapshot | null;
  gold: number;
  items: readonly ItemView[];
  onClose: () => void;
  onRead: (mailId: string) => void;
  onClaim: (mailId: string) => void;
  onDelete: (mailId: string) => void;
  onSend: (fields: MailSendFields) => boolean;
};

function timeLabel(epochMs: number): string {
  return new Date(epochMs).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function claimable(message: MailMessageView): boolean {
  return message.claimedAt === undefined && (message.gold > 0 || message.attachments.length > 0);
}

function deletable(message: MailMessageView): boolean {
  return message.claimedAt !== undefined || !claimable(message);
}

/**
 * Town mailbox panel (ADR-062, ADR-063). It renders the private server
 * snapshot and submits intents; claiming and sending gold/items is settled by
 * the room transaction. The compose tab is optimistic only about clearing the
 * form: it waits until the committed asset snapshot shows the gold debit or
 * the selected stacks leaving the bag.
 */
export function MailPanel({
  npcName,
  snapshot,
  gold,
  items,
  onClose,
  onRead,
  onClaim,
  onDelete,
  onSend,
}: MailPanelProps): JSX.Element {
  const [tab, setTab] = useState<MailTab>('inbox');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [goldInput, setGoldInput] = useState('');
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [pendingSend, setPendingSend] = useState<{ gold: number; itemIds: string[] } | null>(null);

  const selected = snapshot?.messages.find((message) => message.mailId === selectedId) ?? null;
  const attachable = items.filter((item) => item.tradeable !== false);
  const goldValue = Number.parseInt(goldInput, 10);
  const sendGold = Number.isInteger(goldValue) && goldValue > 0 ? goldValue : 0;
  const canSend =
    recipientName.trim().length >= 2 &&
    selectedItemIds.length <= MAIL_MAX_ATTACHMENTS &&
    sendGold <= Math.min(gold, MAIL_MAX_GOLD) &&
    (sendGold > 0 || selectedItemIds.length > 0);

  // A rejected send leaves the bag and wallet untouched, so the form stays
  // editable; a committed send clears it once the new snapshot arrives.
  useEffect(() => {
    if (pendingSend === null) {
      return;
    }
    const goldDropped = gold < pendingSend.gold;
    const itemsGone = pendingSend.itemIds.every(
      (itemId) => !items.some((item) => item.itemId === itemId),
    );
    if (!goldDropped && !itemsGone) {
      return;
    }
    setRecipientName('');
    setSubject('');
    setBody('');
    setGoldInput('');
    setSelectedItemIds([]);
    setPendingSend(null);
  }, [gold, items, pendingSend]);

  const select = (message: MailMessageView): void => {
    setSelectedId(message.mailId);
    if (message.readAt === undefined) {
      onRead(message.mailId);
    }
  };

  const toggleAttachment = (itemId: string): void => {
    setSelectedItemIds((previous) => {
      if (previous.includes(itemId)) {
        return previous.filter((entry) => entry !== itemId);
      }
      return previous.length >= MAIL_MAX_ATTACHMENTS ? previous : [...previous, itemId];
    });
  };

  const submit = (): void => {
    if (!canSend) {
      return;
    }
    const fields: MailSendFields = {
      recipientName: recipientName.trim(),
      gold: sendGold,
      itemIds: selectedItemIds,
      ...(subject.trim().length === 0 ? {} : { subject: subject.trim() }),
      ...(body.trim().length === 0 ? {} : { body: body.trim() }),
    };
    if (onSend(fields)) {
      setPendingSend({ gold: sendGold, itemIds: [...selectedItemIds] });
    }
  };

  return (
    <aside className="hud shop-panel mail-panel" data-testid="mail-panel" aria-label="邮箱">
      <div className="panel-heading">
        <h2>{npcName}</h2>
        <span data-testid="mail-unread-count">
          未读 {snapshot === null ? '—' : String(snapshot.unreadCount)}
        </span>
        <button type="button" className="panel-close" data-testid="mail-close" onClick={onClose}>
          关闭
        </button>
      </div>

      {snapshot === null ? (
        <p className="empty" data-testid="mail-loading">
          正在查询邮件…
        </p>
      ) : (
        <>
          <div className="shop-tabs">
            <button
              type="button"
              data-testid="mail-tab-inbox"
              aria-pressed={tab === 'inbox'}
              onClick={() => {
                setTab('inbox');
              }}
            >
              收件箱
            </button>
            <button
              type="button"
              data-testid="mail-tab-compose"
              aria-pressed={tab === 'compose'}
              onClick={() => {
                setTab('compose');
              }}
            >
              写信
            </button>
          </div>

          {tab === 'inbox' ? (
            snapshot.messages.length === 0 ? (
              <p className="empty" data-testid="mail-empty">
                暂时没有邮件。拍卖行到期的物品与玩家寄来的信件会出现在这里。
              </p>
            ) : (
              <>
                <ul className="shop-list mail-list" data-testid="mail-list">
                  {snapshot.messages.map((message) => {
                    const unread = message.readAt === undefined;
                    return (
                      <li key={message.mailId}>
                        <button
                          type="button"
                          className={`mail-row${unread ? ' mail-row-unread' : ''}${
                            message.mailId === selectedId ? ' mail-row-selected' : ''
                          }`}
                          data-testid="mail-item"
                          data-mail-id={message.mailId}
                          data-sender={message.sender}
                          data-unread={unread ? 'true' : 'false'}
                          aria-pressed={message.mailId === selectedId}
                          onClick={() => {
                            select(message);
                          }}
                        >
                          <span className="mail-row-head">
                            <strong>{message.subject}</strong>
                            {unread ? <em className="mail-dot" aria-label="未读" /> : null}
                          </span>
                          <span className="mail-row-meta">
                            {message.senderName} · {timeLabel(message.createdAt)}
                          </span>
                          <span className="mail-row-meta">
                            {message.gold > 0 ? `${String(message.gold)} 金币 ` : ''}
                            {message.attachments.length > 0
                              ? `附件 ${String(message.attachments.length)} 件`
                              : ''}
                            {message.claimedAt !== undefined ? ' · 已领取' : ''}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {selected !== null ? (
                  <section
                    className="mail-detail"
                    data-testid="mail-detail"
                    data-mail-id={selected.mailId}
                  >
                    <h3>{selected.subject}</h3>
                    {selected.body.length > 0 ? <p className="mail-body">{selected.body}</p> : null}
                    {selected.attachments.length > 0 ? (
                      <ul className="mail-attachments" data-testid="mail-attachments">
                        {selected.attachments.map((attachment) => (
                          <li
                            key={attachment.itemId}
                            className="mail-attachment"
                            data-testid="mail-attachment"
                            data-template-id={attachment.item.templateId}
                          >
                            <ItemIcon
                              templateId={attachment.item.templateId}
                              kind={attachment.item.kind}
                              quality={qualityOf(attachment.item)}
                            />
                            <span>
                              {attachment.item.name} ×{String(attachment.item.quantity)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {selected.gold > 0 ? (
                      <p className="mail-gold" data-testid="mail-gold">
                        金币 {selected.gold}
                      </p>
                    ) : null}
                    <div className="mail-actions">
                      {selected.sender === 'player' ? (
                        <button
                          type="button"
                          data-testid="mail-reply"
                          onClick={() => {
                            setRecipientName(selected.senderName);
                            setSubject(`回复：${selected.subject}`.slice(0, 60));
                            setTab('compose');
                          }}
                        >
                          回信
                        </button>
                      ) : null}
                      {claimable(selected) ? (
                        <button
                          type="button"
                          data-testid="mail-claim"
                          onClick={() => {
                            onClaim(selected.mailId);
                          }}
                        >
                          领取附件与金币
                        </button>
                      ) : null}
                      {deletable(selected) ? (
                        <button
                          type="button"
                          data-testid="mail-delete"
                          onClick={() => {
                            onDelete(selected.mailId);
                          }}
                        >
                          删除邮件
                        </button>
                      ) : null}
                    </div>
                  </section>
                ) : (
                  <p className="empty" data-testid="mail-pick">
                    选择一封邮件查看内容
                  </p>
                )}
              </>
            )
          ) : (
            <section className="mail-compose" data-testid="mail-compose">
              <label className="mail-field">
                <span>收件人</span>
                <input
                  data-testid="mail-recipient"
                  value={recipientName}
                  maxLength={12}
                  placeholder="角色名（在线或离线均可）"
                  onChange={(event) => {
                    setRecipientName(event.target.value);
                  }}
                />
              </label>
              <label className="mail-field">
                <span>主题</span>
                <input
                  data-testid="mail-subject"
                  value={subject}
                  maxLength={60}
                  placeholder="留空则显示「无标题」"
                  onChange={(event) => {
                    setSubject(event.target.value);
                  }}
                />
              </label>
              <label className="mail-field">
                <span>正文</span>
                <textarea
                  data-testid="mail-body"
                  value={body}
                  maxLength={500}
                  rows={3}
                  placeholder="可选"
                  onChange={(event) => {
                    setBody(event.target.value);
                  }}
                />
              </label>
              <label className="mail-field">
                <span>金币</span>
                <input
                  data-testid="mail-gold-input"
                  inputMode="numeric"
                  value={goldInput}
                  placeholder={`最多 ${String(Math.min(gold, MAIL_MAX_GOLD))}`}
                  onChange={(event) => {
                    setGoldInput(event.target.value.replace(/[^0-9]/gu, '').slice(0, 7));
                  }}
                />
              </label>

              <div className="mail-attach-head">
                <span>附件（整堆寄出，最多 {MAIL_MAX_ATTACHMENTS} 件）</span>
                <span data-testid="mail-attach-count">已选 {selectedItemIds.length}</span>
              </div>
              <ul className="shop-list mail-attach-list" data-testid="mail-attach-items">
                {attachable.map((item) => {
                  const checked = selectedItemIds.includes(item.itemId);
                  return (
                    <li key={item.itemId}>
                      <button
                        type="button"
                        className={`mail-attach-row${checked ? ' mail-attach-row-selected' : ''}`}
                        data-testid="mail-attach-item"
                        data-item-id={item.itemId}
                        data-template-id={item.templateId}
                        aria-pressed={checked}
                        onClick={() => {
                          toggleAttachment(item.itemId);
                        }}
                      >
                        <ItemIcon
                          templateId={item.templateId}
                          kind={item.kind}
                          quality={qualityOf(item)}
                        />
                        <span className="mail-attach-copy">
                          <strong>
                            {item.name}
                            {qualityOf(item) === 'rare' ? (
                              <em className="item-quality-tag">{QUALITY_LABELS.rare}</em>
                            ) : null}
                          </strong>
                          <span className="shop-offer-meta">
                            ×{String(item.quantity)} · {itemStatLine(item)}
                          </span>
                        </span>
                        <span className="mail-attach-check">{checked ? '已选' : '选择'}</span>
                      </button>
                    </li>
                  );
                })}
                {attachable.length === 0 ? <li className="empty">背包里没有可寄送的物品</li> : null}
              </ul>

              <p className="shop-hint" data-testid="mail-send-summary">
                将寄出 {selectedItemIds.length} 件物品 · {sendGold} 金币（手上 {gold} 金币）
              </p>
              <div className="mail-actions">
                <button type="button" data-testid="mail-send" disabled={!canSend} onClick={submit}>
                  寄出
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </aside>
  );
}
