import React, { useCallback, useEffect, useLayoutEffect, useState, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import client from '../lib/hc';
import AppIcon from './AppIcon';

interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: number;
  created_at: string;
  battle_id?: string | null;
}

interface NotificationsCenterProps {
  currentUser: { uid: string } | null;
}

function isNotificationItem(value: unknown): value is NotificationItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return ['id', 'user_id', 'title', 'message', 'type', 'created_at'].every(key => typeof item[key] === 'string')
    && (item.is_read === 0 || item.is_read === 1)
    && (item.battle_id == null || typeof item.battle_id === 'string');
}

// Keying by account clears the previous list and closes its panel before rendering
// the next account. Async operations also own their session lifetime and token.
const NotificationsCenter: React.FC<NotificationsCenterProps> = ({ currentUser }) => (
  currentUser ? <UserNotificationsCenter key={currentUser.uid} userId={currentUser.uid} /> : null
);

const UserNotificationsCenter: React.FC<{ userId: string }> = ({ userId }) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isReadingAll, setIsReadingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const lifetimeRef = useRef({ active: true });
  const fetchVersion = useRef(0);
  const readIds = useRef(new Set<string>());
  const readingAll = useRef<(() => boolean) | null>(null);
  const dropdownId = useId();
  const [panelPosition, setPanelPosition] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);

  const unreadCount = notifications.filter(n => n.is_read === 0).length;
  const captureOwnership = useCallback(() => {
    const lifetime = lifetimeRef.current;
    const token = localStorage.getItem('physiproof_access_token');
    return () => lifetime.active && lifetimeRef.current === lifetime
      && token === localStorage.getItem('physiproof_access_token');
  }, []);

  const fetchNotifications = useCallback(async () => {
    const ownsResponse = captureOwnership();
    const version = ++fetchVersion.current;
    try {
      const res = await client.api.notifications.$get();
      if (!res.ok) throw new Error('Notification fetch failed');
      const data: unknown = await res.json();
      if (!data || typeof data !== 'object' || !('notifications' in data)
        || !Array.isArray(data.notifications)) throw new Error('Invalid notification response');
      if (!ownsResponse() || version !== fetchVersion.current) return;
      // A token refresh can invalidate an in-flight bulk read without remounting
      // this account. Its next owned fetch releases that obsolete busy state.
      if (readingAll.current && !readingAll.current()) {
        readingAll.current = null;
        setIsReadingAll(false);
      }
      setNotifications(data.notifications.filter(isNotificationItem).filter(n => n.user_id === userId).map(n => (
        readIds.current.has(n.id) ? { ...n, is_read: 1 } : n
      )));
    } catch {
      if (ownsResponse() && version === fetchVersion.current) setError('通知を取得できませんでした。もう一度お試しください。');
    }
  }, [captureOwnership, userId]);

  useEffect(() => {
    const lifetime = { active: true };
    lifetimeRef.current = lifetime;
    void fetchNotifications();
    const interval = setInterval(() => void fetchNotifications(), 30000);
    return () => {
      lifetime.active = false;
      clearInterval(interval);
    };
  }, [fetchNotifications]);

  const positionPanel = useCallback(() => {
    const anchor = buttonRef.current?.getBoundingClientRect();
    if (!anchor) return;
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const viewportHeight = viewport?.height ?? window.innerHeight;
    const width = Math.min(360, Math.max(0, viewportWidth - 24));
    const maxHeight = Math.min(440, Math.max(0, viewportHeight - 24));
    const left = Math.max(viewportLeft + 12, Math.min(anchor.right - width, viewportLeft + viewportWidth - width - 12));
    const height = Math.min(panelRef.current?.getBoundingClientRect().height ?? maxHeight, maxHeight);
    const below = anchor.bottom + 8;
    const top = below + height <= viewportTop + viewportHeight - 12
      ? Math.max(viewportTop + 12, below)
      : Math.max(viewportTop + 12, Math.min(anchor.top - height - 8, viewportTop + viewportHeight - height - 12));
    setPanelPosition({ top, left, width, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    positionPanel();
    window.addEventListener('resize', positionPanel);
    window.addEventListener('scroll', positionPanel, true);
    window.visualViewport?.addEventListener('resize', positionPanel);
    window.visualViewport?.addEventListener('scroll', positionPanel);
    return () => {
      window.removeEventListener('resize', positionPanel);
      window.removeEventListener('scroll', positionPanel, true);
      window.visualViewport?.removeEventListener('resize', positionPanel);
      window.visualViewport?.removeEventListener('scroll', positionPanel);
    };
  }, [isOpen, notifications, error, positionPanel]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)
        && !panelRef.current?.contains(event.target)) setIsOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen]);

  const handleMarkAsRead = async (id: string): Promise<boolean> => {
    const ownsResponse = captureOwnership();
    try {
      const res = await client.api.notifications[':id'].read.$post({ param: { id } });
      if (!ownsResponse()) return false;
      if (!res.ok) throw new Error('Notification read failed');
      readIds.current.add(id);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: 1 } : n));
      return true;
    } catch {
      if (ownsResponse()) setError('既読にできなかった通知があります。もう一度お試しください。');
      return false;
    }
  };

  const handleMarkAllAsRead = async () => {
    if (readingAll.current?.()) return;
    const unread = notifications.filter(n => n.is_read === 0);
    if (!unread.length) return;
    const ownsResponse = captureOwnership();
    readingAll.current = ownsResponse;
    setIsReadingAll(true);
    setError(null);
    // Only successful requested IDs become read. Failed requests and notifications
    // delivered while this batch runs remain unread.
    await Promise.allSettled(unread.map(n => handleMarkAsRead(n.id)));
    if (ownsResponse()) {
      readingAll.current = null;
      setIsReadingAll(false);
    }
  };

  const handleReviewInvitation = (notification: NotificationItem) => {
    const battleId = notification.battle_id?.trim();
    if (!battleId) return;
    if (notification.is_read === 0) void handleMarkAsRead(notification.id);
    setIsOpen(false);
    window.dispatchEvent(new CustomEvent('foope-open-team-battle', { detail: { battleId } }));
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`通知を${isOpen ? '閉じる' : '表示'}（未読${unreadCount}件）`}
        aria-expanded={isOpen}
        aria-controls={dropdownId}
        onClick={() => {
          if (!isOpen) {
            positionPanel();
            setError(null);
            void fetchNotifications();
          }
          setIsOpen(!isOpen);
        }}
        style={{
          background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: '10px', width: '36px', height: '36px', display: 'flex',
          alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#fff',
          position: 'relative', boxSizing: 'border-box',
        }}
      >
        <AppIcon name="bell" size={20} />
        {unreadCount > 0 && (
          <span aria-hidden="true" style={{
            position: 'absolute', top: '-2px', right: '-2px', backgroundColor: '#ff3b30', color: '#fff',
            borderRadius: '50%', minWidth: '16px', height: '16px', fontSize: '9px', fontWeight: 'bold',
            display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #030303',
          }}>{unreadCount}</span>
        )}
      </button>
      {isOpen && panelPosition && createPortal(
        <div
          ref={panelRef}
          id={dropdownId}
          className="notifications-dropdown"
          role="region"
          aria-label="通知一覧"
          style={{
            position: 'fixed', ...panelPosition, boxSizing: 'border-box',
            overflowY: 'auto', backgroundColor: 'rgba(12, 12, 12, 0.98)',
            backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: '14px',
            boxShadow: '0 10px 40px rgba(0,0,0,0.8)', zIndex: 10000,
            display: 'flex', flexDirection: 'column', textAlign: 'left',
            whiteSpace: 'normal', overflowWrap: 'anywhere',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '8px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 'bold', color: '#fff' }}>通知</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {unreadCount > 0 && (
                <button type="button" onClick={() => void handleMarkAllAsRead()} disabled={isReadingAll} style={{
                  background: 'none', border: 'none', color: 'var(--neon-blue)', fontSize: '0.72rem',
                  fontWeight: 'bold', cursor: isReadingAll ? 'wait' : 'pointer', padding: 0, minHeight: '36px',
                }}>{isReadingAll ? '既読にしています…' : 'すべて既読にする'}</button>
              )}
              <button type="button" aria-label="通知を閉じる" onClick={() => { setIsOpen(false); buttonRef.current?.focus(); }} style={{
                background: 'none', border: 0, color: '#aaa', cursor: 'pointer', minHeight: '36px', padding: '4px',
              }}><AppIcon name="close" size={16} /></button>
            </div>
          </div>
          {error && <div role="status" style={{ padding: '10px 16px', color: '#ffc184', fontSize: '0.75rem' }}>{error}</div>}
          <div style={{ overflowY: 'auto', minHeight: 0, flex: 1 }}>
            {notifications.length === 0 ? (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#999', fontSize: '0.78rem' }}>通知はありません</div>
            ) : notifications.map(n => {
              const isUnread = n.is_read === 0;
              const isInvitation = n.type === 'battle_invitation';
              return (
                <div key={n.id} style={{
                  padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.06)',
                  backgroundColor: isUnread ? 'rgba(0, 212, 255, 0.04)' : 'transparent',
                }}>
                  <button type="button" onClick={() => { if (isUnread) { setError(null); void handleMarkAsRead(n.id); } }} aria-label={`${isUnread ? '未読：' : ''}${n.title}`} style={{
                    display: 'block', width: '100%', padding: 0, border: 0, background: 'none',
                    textAlign: 'left', cursor: isUnread ? 'pointer' : 'default', color: 'inherit', overflowWrap: 'anywhere',
                  }}>
                    <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 'bold', color: isUnread ? '#fff' : '#aaa' }}>
                      {isUnread && <span style={{ color: 'var(--neon-blue)', marginRight: '6px' }}>未読</span>}
                      {n.title || (isInvitation ? 'チーム対戦の申し込み' : 'お知らせ')}
                    </span>
                    <span style={{ display: 'block', fontSize: '0.74rem', color: isUnread ? '#d1d1d6' : '#999', marginTop: '4px', lineHeight: 1.5 }}>{n.message}</span>
                  </button>
                  {isInvitation && n.battle_id?.trim() && (
                    <button type="button" onClick={() => handleReviewInvitation(n)} style={{
                      display: 'block', marginTop: '10px', minHeight: '44px', maxWidth: '100%', padding: '8px 12px',
                      border: '1px solid rgba(0,212,255,0.4)', borderRadius: '8px', background: 'rgba(0,212,255,0.08)',
                      color: 'var(--neon-blue)', fontSize: '0.76rem', fontWeight: 'bold', cursor: 'pointer',
                    }}>対戦申し込みを確認</button>
                  )}
                  <div style={{ fontSize: '0.65rem', color: '#999', marginTop: '6px' }}>
                    {n.created_at ? new Date(n.created_at).toLocaleString('ja-JP', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                  </div>
                </div>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default NotificationsCenter;
