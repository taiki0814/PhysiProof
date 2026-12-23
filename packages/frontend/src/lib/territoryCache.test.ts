import { beforeEach, describe, expect, it, vi } from 'vitest';
const get = vi.hoisted(() => vi.fn());
vi.mock('./hc', () => ({ default: { api: { territories: { $get: get } } }, API_BASE_URL: 'fixture' }));
import { PUBLIC_MAP_CACHE_KEY, loadWorldTerritories } from './territoryCache';
import { escapeMapText } from './mapText';

describe('private territory map reads', () => {
  beforeEach(() => {
    get.mockReset();
    vi.stubGlobal('localStorage', {removeItem:vi.fn(),setItem:vi.fn()});
  });

  it('renders user-supplied map labels as text', () => {
    expect(escapeMapText('<img src=x onerror="bad()">')).toBe('&lt;img src=x onerror=&quot;bad()&quot;&gt;');
  });

  it('removes old public snapshots and never persists private ones', async () => {
    const territories=[{id:'allowed'}];
    get.mockResolvedValue(Response.json({territories},{headers:{ETag:'old'}}));
    expect(await loadWorldTerritories('all')).toEqual(territories);
    expect(localStorage.removeItem).toHaveBeenCalledWith(PUBLIC_MAP_CACHE_KEY);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledWith({query:{scope:'all'}},{init:{signal:undefined,cache:'no-store'}});
  });

  it('offers no stale fallback after expiry or loss of connection', async () => {
    get.mockResolvedValueOnce(new Response(null,{status:401})).mockRejectedValueOnce(new Error('offline'));
    await expect(loadWorldTerritories('friends')).rejects.toThrow('再ログイン');
    await expect(loadWorldTerritories('all')).rejects.toThrow('offline');
  });
});
