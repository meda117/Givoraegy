// ============================================================
// GIVORA — IN-MEMORY CLIENT CACHE FOR HIGH-SPEED ADMIN & STORE
// Eliminates navigation delays by serving cached data instantly
// while revalidating from Firestore in the background.
// ============================================================

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const memoryCache = new Map<string, CacheEntry<any>>();

export function getCachedData<T>(key: string, ttlMs = 45000): T | null {
  if (typeof window === 'undefined') return null;
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > ttlMs) {
    memoryCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCachedData<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return;
  memoryCache.set(key, {
    data,
    timestamp: Date.now(),
  });
}

export function invalidateCache(key?: string): void {
  if (key) {
    memoryCache.delete(key);
  } else {
    memoryCache.clear();
  }
}
