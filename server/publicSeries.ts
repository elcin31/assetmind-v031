/** Per-instance cache and request coalescing for public FRED and SEC datasets. */
const cache = new Map<string, { expires: number; value: string }>();
const pending = new Map<string, Promise<string>>();
const blockedUntil = new Map<string, number>();
const lastStart = new Map<string, number>();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function download(url: string, ttl: number) {
  const host = new URL(url).hostname;
  for (let attempt = 0; attempt < 2; attempt++) {
    if ((blockedUntil.get(host) ?? 0) > Date.now())
      throw new Error("Поставщик ограничил частоту запросов.");
    const start = Math.max(Date.now(), (lastStart.get(host) ?? 0) + 250);
    if (start - Date.now() > 2000)
      throw new Error("Очередь запросов заполнена.");
    lastStart.set(host, start);
    await sleep(Math.max(0, start - Date.now()));
    if ((blockedUntil.get(host) ?? 0) > Date.now())
      throw new Error("Действует ограничение поставщика.");
    const response = await fetch(url, {
      headers: {
        "User-Agent":
          "AssetMind/3.0 (https://github.com/elcin31/assetmind-v031)",
      },
      signal: AbortSignal.timeout(9000),
    });
    if (response.status === 429) {
      const header = response.headers.get("retry-after");
      const seconds = header && /^\d+$/.test(header) ? Number(header) : 60;
      blockedUntil.set(host, Date.now() + seconds * 1000);
    }
    if (!response.ok) {
      await response.body?.cancel();
      if (attempt === 0 && response.status >= 500) continue;
      throw new Error("Источник вернул HTTP " + response.status);
    }
    const value = await response.text();
    if (cache.size >= 12) cache.delete(cache.keys().next().value!);
    cache.set(url, { expires: Date.now() + ttl, value });
    return value;
  }
  throw new Error("Источник временно недоступен.");
}

export async function publicSeries(url: string, ttl: number) {
  const found = cache.get(url);
  if (found && found.expires > Date.now()) return found.value;
  const active = pending.get(url);
  if (active) return active;
  const task = download(url, ttl).finally(() => pending.delete(url));
  pending.set(url, task);
  return task;
}
