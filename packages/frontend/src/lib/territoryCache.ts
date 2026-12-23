import client, { API_BASE_URL } from './hc';

export const PUBLIC_MAP_CACHE_KEY = `physiproof_public_map_v1:${API_BASE_URL || 'local'}`;

export async function loadWorldTerritories(scope: 'all' | 'friends', signal?: AbortSignal) {
  // Remove the snapshot used before map visibility became account-specific.
  try { localStorage.removeItem(PUBLIC_MAP_CACHE_KEY); } catch { /* Storage may be unavailable. */ }
  const response = await client.api.territories.$get({ query: { scope } }, {
    init: { signal, cache: 'no-store' },
  });
  if (!response.ok) throw new Error(response.status === 401 ? '再ログインしてください。' : '領域を読み込めませんでした。');
  return (await response.json()).territories;
}
