import type { QueryClient, QueryKey } from "@tanstack/react-query";

const CACHE_NAMESPACE = "harngan:swr-cache:";
const CACHE_PREFIX = `${CACHE_NAMESPACE}v3:`;
const ALLOWED_ROOT_KEYS = new Set([
  "me",
  "groups",
  "group",
  "expenses",
  "analytics",
  "settlements",
  "recurring",
  "activity",
]);

interface SerializedEntry {
  key: QueryKey;
  data: unknown;
}

function getStorageKey(userId: string): string {
  return `${CACHE_PREFIX}${userId}`;
}

/**
 * Hydrate TanStack Query with previously cached non-sensitive display snapshots.
 * Uses updatedAt=1 so React paints cached UI immediately while TanStack Query
 * immediately revalidates from the backend in the background (true SWR).
 */
export function hydrateUserCache(queryClient: QueryClient, userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return;
    const entries = JSON.parse(raw) as SerializedEntry[];
    if (!Array.isArray(entries)) return;

    for (const entry of entries) {
      if (!Array.isArray(entry?.key) || typeof entry.key[0] !== "string") continue;
      if (!ALLOWED_ROOT_KEYS.has(entry.key[0])) continue;
      if (entry.data === undefined) continue;

      const existing = queryClient.getQueryData(entry.key);
      if (existing === undefined) {
        queryClient.setQueryData(entry.key, entry.data, { updatedAt: 1 });
      }
    }
  } catch {
    // Ignore corrupted cache or blocked storage (e.g., private browsing).
  }
}

/**
 * Persist successful display queries to localStorage (debounced) so the next app
 * open paints instantaneously before background revalidation completes.
 */
export function subscribeCachePersistence(
  queryClient: QueryClient,
  userId: string
): () => void {
  if (typeof window === "undefined" || !userId) return () => undefined;

  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    try {
      const queries = queryClient.getQueryCache().getAll();
      const entries: SerializedEntry[] = [];

      for (const q of queries) {
        const root = q.queryKey[0];
        if (typeof root !== "string" || !ALLOWED_ROOT_KEYS.has(root)) continue;
        if (q.state.status !== "success" || q.state.data === undefined) continue;
        entries.push({ key: q.queryKey, data: q.state.data });
      }

      // Cap persisted snapshot list to stay well under localStorage limits.
      const trimmed = entries.slice(-40);
      window.localStorage.setItem(getStorageKey(userId), JSON.stringify(trimmed));
    } catch {
      // Ignore storage quota or serialization errors safely.
    }
  };

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" && event.type !== "removed") return;
    const root = event.query?.queryKey?.[0];
    if (typeof root !== "string" || !ALLOWED_ROOT_KEYS.has(root)) return;

    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 250);
  });

  return () => {
    if (timer) clearTimeout(timer);
    unsubscribe();
  };
}

export function clearAllPersistedCaches(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(CACHE_NAMESPACE)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors.
  }
}
