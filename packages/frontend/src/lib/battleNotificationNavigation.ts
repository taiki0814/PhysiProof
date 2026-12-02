const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function battleNotificationId(value: unknown): string | null {
  return typeof value === 'string' && uuid.test(value) ? value.toLowerCase() : null;
}
export function battleNotificationFromSearch(search: string): string | null {
  return battleNotificationId(new URLSearchParams(search).get('battle_invitation'));
}
export function battleNotificationPath(id: string): string | null {
  const safe = battleNotificationId(id);
  return safe ? `/dashboard?tab=team&battle_invitation=${safe}` : null;
}
