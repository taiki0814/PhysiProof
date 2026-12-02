import React from 'react';
import type { NativeNotificationsModel } from '../lib/nativeNotifications';
import './NativeNotificationSettings.css';

export default function NativeNotificationSettings({ notifications }: { notifications: NativeNotificationsModel }) {
  const { availability, permission, registered, busy, error, refresh, requestPermission } = notifications;
  const status = availability === 'checking' ? '端末通知の対応状況を確認しています…'
    : availability === 'unavailable' ? '端末通知は対応するAndroid版foopeアプリで利用できます。'
    : permission === 'not_requested' ? '端末通知はまだ許可されていません。'
    : permission === 'denied' ? '端末通知は許可されていません。端末の設定でfoopeの通知を確認してください。'
    : registered ? 'この端末で対戦のお知らせを受け取れます。'
    : '通知は許可されています。端末への登録を確認してください。';
  return (
    <section className="pp-native-notifications" aria-label="端末通知の設定" aria-busy={busy}>
      <h3>端末への通知</h3>
      <p>アプリを閉じていても、対戦の招待や終了を端末に通知します。</p>
      <p role="status" className="pp-native-notifications__status">{status}</p>
      <p className="pp-native-notifications__note">通知を許可しなくても、アプリ内のベルからお知らせを確認できます。</p>
      {error && <p role="alert" className="pp-native-notifications__error">{error}</p>}
      <div className="pp-native-notifications__actions">
        {availability === 'available' && permission !== 'granted' && (
          <button type="button" disabled={busy} onClick={() => void requestPermission()}>
            {permission === 'denied' ? '通知の許可を再確認' : '端末通知を許可'}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          {busy ? '確認中…' : '設定を再確認'}
        </button>
      </div>
    </section>
  );
}
