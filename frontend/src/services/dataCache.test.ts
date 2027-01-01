import { describe, expect, it, vi } from 'vitest';
import {
  clearPrivateCache,
  dedupeRequest,
  invalidateCachePrefix,
  readCache,
  writeCache,
} from './dataCache';

describe('dataCache user isolation & request deduplication', () => {
  it('isolates cached entries strictly per auth token and clears on logout', () => {
    clearPrivateCache();
    const tokenA = 'header.payload.signature_user_A_1234567890';
    const tokenB = 'header.payload.signature_user_B_0987654321';

    writeCache(tokenA, 'dashboard:all', { net: 50000 });
    writeCache(tokenB, 'dashboard:all', { net: -1200 });

    expect(readCache(tokenA, 'dashboard:all')).toEqual({ net: 50000 });
    expect(readCache(tokenB, 'dashboard:all')).toEqual({ net: -1200 });
    expect(readCache(null, 'dashboard:all')).toBeNull();

    invalidateCachePrefix('dashboard:');
    expect(readCache(tokenA, 'dashboard:all')).toBeNull();
    expect(readCache(tokenB, 'dashboard:all')).toBeNull();

    writeCache(tokenA, 'tx:list:p1', { total: 42 });
    clearPrivateCache();
    expect(readCache(tokenA, 'tx:list:p1')).toBeNull();
  });

  it('deduplicates identical concurrent in-flight requests per user', async () => {
    clearPrivateCache();
    const token = 'header.payload.signature_user_C_1234567890';
    const factory = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true };
    });

    const [a, b, c] = await Promise.all([
      dedupeRequest(token, 'budgets:list', factory),
      dedupeRequest(token, 'budgets:list', factory),
      dedupeRequest(token, 'budgets:list', factory),
    ]);

    expect(factory).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(c).toEqual({ ok: true });
  });
});
