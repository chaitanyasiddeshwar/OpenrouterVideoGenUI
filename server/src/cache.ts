/** Simple in-memory TTL cache with single-flight deduplication. */

interface Entry<T> {
  value: T;
  expires: number;
}

const store = new Map<string, Entry<unknown>>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  // single-flight: concurrent callers share one loader run
  if ((hit as unknown as { pending?: Promise<T> } | undefined)?.pending) {
    return (hit as unknown as { pending: Promise<T> }).pending;
  }
  const pending = loader().then((value) => {
    store.set(key, { value, expires: Date.now() + ttlMs });
    return value;
  });
  store.set(key, { value: pending as unknown as T, expires: 0 });
  try {
    return await pending;
  } catch (e) {
    store.delete(key); // fail soft: don't cache errors
    throw e;
  } finally {
    // clear the transient pending marker entry if it wasn't replaced
    const cur = store.get(key);
    if (cur && cur.expires === 0) store.set(key, { value: pending, expires: Date.now() + ttlMs });
  }
}

export function clearCache(prefix?: string) {
  for (const k of store.keys()) {
    if (!prefix || k.startsWith(prefix)) store.delete(k);
  }
}
