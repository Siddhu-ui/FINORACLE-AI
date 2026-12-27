/**
 * User-scoped, period-isolated in-memory SWR cache + in-flight request deduplicator
 * for authenticated FinOracle AI responses.
 * - Eliminates unnecessary skeleton flashes when navigating between pages or switching filters.
 * - Deduplicates identical concurrent GET requests per user session.
 * - Isolates entries by active JWT scope so different users never share cached data.
 * - Invalidates cleanly on mutations (imports, edits, deletes, budget/goal/profile/ML saves).
 * - Purges completely on sign-out or account switch.
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes soft window (always revalidated in background)

function getUserScope(token: string | null): string {
  if (!token) return 'anon';
  // Use last 24 chars of JWT signature as a lightweight per-session scope discriminator
  return token.slice(-24);
}

export function makeScopedKey(token: string | null, key: string): string {
  return `${getUserScope(token)}::${key}`;
}

export function readCache<T>(
  token: string | null,
  key: string,
  maxAgeMs = DEFAULT_MAX_AGE_MS
): T | null {
  if (!token) return null;
  const scoped = makeScopedKey(token, key);
  const entry = store.get(scoped);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > maxAgeMs) {
    store.delete(scoped);
    return null;
  }
  return entry.data as T;
}

export function writeCache<T>(token: string | null, key: string, data: T): void {
  if (!token) return;
  store.set(makeScopedKey(token, key), {
    data,
    timestamp: Date.now(),
  });
}

/**
 * Deduplicate identical concurrent requests per authenticated user.
 * If an identical request is already in flight, returns the existing Promise.
 */
export function dedupeRequest<T>(
  token: string | null,
  key: string,
  factory: () => Promise<T>
): Promise<T> {
  if (!token) return factory();
  const scoped = makeScopedKey(token, key);
  const existing = inflight.get(scoped) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = factory().finally(() => {
    if (inflight.get(scoped) === promise) {
      inflight.delete(scoped);
    }
  });
  inflight.set(scoped, promise);
  return promise;
}

export function invalidateCachePrefix(prefix?: string): void {
  if (!prefix) {
    store.clear();
    inflight.clear();
    return;
  }
  for (const k of Array.from(store.keys())) {
    const sepIdx = k.indexOf('::');
    const logical = sepIdx >= 0 ? k.slice(sepIdx + 2) : k;
    if (logical.startsWith(prefix)) {
      store.delete(k);
    }
  }
  for (const k of Array.from(inflight.keys())) {
    const sepIdx = k.indexOf('::');
    const logical = sepIdx >= 0 ? k.slice(sepIdx + 2) : k;
    if (logical.startsWith(prefix)) {
      inflight.delete(k);
    }
  }
}

export function clearPrivateCache(): void {
  store.clear();
  inflight.clear();
}
