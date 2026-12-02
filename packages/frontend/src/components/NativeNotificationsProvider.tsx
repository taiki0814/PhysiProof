import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { authSessionResponseSchema } from '@my-app/shared';
import { clearNativeNotifications, useNativeNotifications, type NativeNotificationsModel } from '../lib/nativeNotifications';

type LocalSession = { userId: string; accessToken: string };
const NotificationsContext = createContext<NativeNotificationsModel | null>(null);

function readLocalSession(): LocalSession | null {
  try {
    // restoreAuthSession stores the validated response profile separately from
    // its access token. Reconstruct that boundary; the server remains authority.
    const profile: unknown = JSON.parse(localStorage.getItem('physiproof_user') ?? 'null');
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return null;
    const parsed = authSessionResponseSchema.safeParse({
      ...profile, accessToken: localStorage.getItem('physiproof_access_token'),
    });
    if (!parsed.success || !parsed.data.userId.trim()) return null;
    return { userId: parsed.data.userId, accessToken: parsed.data.accessToken };
  } catch { return null; }
}

/** Own once above routes and connectivity gates; consumers never own the binding. */
export default function NativeNotificationsProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<LocalSession | null>(readLocalSession);
  const expiredToken = useRef<string | null>(null);

  useEffect(() => {
    const restored = () => {
      const next = readLocalSession();
      const valid = next && next.accessToken !== expiredToken.current ? next : null;
      setSession(previous => previous?.userId === valid?.userId && previous?.accessToken === valid?.accessToken
        ? previous : valid);
    };
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key === 'physiproof_user' || event.key === 'physiproof_access_token') restored();
    };
    const expired = () => {
      expiredToken.current = localStorage.getItem('physiproof_access_token');
      // Invalidate immediately, before React effects reconcile the identity.
      void clearNativeNotifications();
      setSession(null);
    };
    window.addEventListener('physiproof-session-restored', restored);
    window.addEventListener('physiproof-session-expired', expired);
    window.addEventListener('storage', changed);
    restored(); // Close the gap between the initial snapshot and subscribing.
    return () => {
      window.removeEventListener('physiproof-session-restored', restored);
      window.removeEventListener('physiproof-session-expired', expired);
      window.removeEventListener('storage', changed);
    };
  }, []);

  const model = useNativeNotifications(session?.userId ?? null);
  return <NotificationsContext.Provider value={model}>{children}</NotificationsContext.Provider>;
}

export function useNotificationSettingsModel(): NativeNotificationsModel {
  const model = useContext(NotificationsContext);
  if (!model) throw new Error('useNotificationSettingsModel requires NativeNotificationsProvider.');
  return model;
}
