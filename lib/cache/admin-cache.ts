// ============================================================
// GIVORA — ULTRA-FAST CLIENT CACHE FOR ADMIN & STORE
// Provides 0ms instant section navigation using Dual-Tier Memory + SessionStorage
// with automatic Stale-While-Revalidate background updates.
// ============================================================

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const memoryCache = new Map<string, CacheEntry<any>>();
const DEFAULT_TTL_MS = 180000; // 3 minutes fresh window

export function getCachedData<T>(key: string, ttlMs = DEFAULT_TTL_MS): T | null {
  if (typeof window === 'undefined') return null;

  // 1. Check Memory Cache (0.01ms)
  const memoryEntry = memoryCache.get(key);
  if (memoryEntry) {
    if (Date.now() - memoryEntry.timestamp <= ttlMs) {
      return memoryEntry.data as T;
    }
  }

  // 2. Check SessionStorage (0.1ms) across page navigations / reloads
  try {
    const raw = sessionStorage.getItem(`givora_cache_${key}`);
    if (raw) {
      const parsed: CacheEntry<T> = JSON.parse(raw);
      if (Date.now() - parsed.timestamp <= ttlMs) {
        // Hydrate back into memory
        memoryCache.set(key, parsed);
        return parsed.data;
      }
      sessionStorage.removeItem(`givora_cache_${key}`);
    }
  } catch (_) {}

  return null;
}

export function setCachedData<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return;
  const entry: CacheEntry<T> = {
    data,
    timestamp: Date.now(),
  };

  memoryCache.set(key, entry);

  try {
    sessionStorage.setItem(`givora_cache_${key}`, JSON.stringify(entry));
  } catch (_) {}
}

export function invalidateCache(key?: string): void {
  if (key) {
    memoryCache.delete(key);
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.removeItem(`givora_cache_${key}`);
      } catch (_) {}
    }
  } else {
    memoryCache.clear();
    if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith('givora_cache_')) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => sessionStorage.removeItem(k));
      } catch (_) {}
    }
  }
}

/**
 * Execute a query with instant stale-while-revalidate.
 * Returns cached data immediately if available, then executes the remote query
 * and fires onUpdate with fresh data without blocking the caller.
 */
export async function fetchWithCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  onUpdate?: (freshData: T) => void,
  ttlMs = DEFAULT_TTL_MS
): Promise<T> {
  const cached = getCachedData<T>(key, ttlMs);

  // Background fetch
  const fetchPromise = fetcher()
    .then((fresh) => {
      setCachedData<T>(key, fresh);
      if (onUpdate) {
        onUpdate(fresh);
      }
      return fresh;
    })
    .catch((err) => {
      console.warn(`[Givora Cache] Background revalidation failed for ${key}:`, err);
      if (cached) return cached;
      throw err;
    });

  if (cached !== null) {
    // Return cached immediately; fetcher runs in background
    return cached;
  }

  // First time load: must await fetcher
  return fetchPromise;
}
