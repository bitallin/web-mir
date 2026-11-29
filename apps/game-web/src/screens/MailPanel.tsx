import type { MailMessageView, MailSnapshot } from '@web-legend/contracts';
import { useState, type JSX } from 'react';

import { qualityOf } from '../lib/inventoryView';
import { ItemIcon } from './ItemIcon';

export type MailPanelProps = {
  npcName: string;
  snapshot: MailSnapshot | null;
  onClose: () => void;
  onRead: (mailId: string) => void;
  onClaim: (mailId: string) => void;
  onDelete: (mailId: string) => void;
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
 * Town mailbox panel (ADR-062). It renders the private server snapshot and
 * submits intents; claiming gold and items is settled by the room transaction.
 */
export function MailPanel({
  npcName,
  snapshot,
  onClose,
  onRead,
  onClaim,
  onDelete,
}: MailPanelProps): JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = snapshot?.messages.find((message) => message.mailId === selectedId) ?? null;

  const select = (message: MailMessageView): void => {
    setSelectedId(message.mailId);
    if (message.readAt === undefined) {
      onRead(message.mailId);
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
      ) : snapshot.messages.length === 0 ? (
        <p className="empty" data-testid="mail-empty">
          暂时没有邮件。拍卖行到期的物品会寄到这里。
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
              <p className="mail-body">{selected.body}</p>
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
      )}
    </aside>
  );
}
