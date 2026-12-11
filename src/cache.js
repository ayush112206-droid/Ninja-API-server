import fs from "node:fs";
import path from "node:path";

const SNAPSHOT_FILE = process.env.CACHE_SNAPSHOT_PATH || "/tmp/ninja_universe_api_snapshot.json";

class ThreeTierCache {
  constructor() {
    this.memory = new Map();
    this.inflight = new Map();
    this.diskSnapshot = this._loadDiskSnapshot();
  }

  _loadDiskSnapshot() {
    try {
      if (fs.existsSync(SNAPSHOT_FILE)) {
        const raw = fs.readFileSync(SNAPSHOT_FILE, "utf8");
        const parsed = JSON.parse(raw);
        return typeof parsed === "object" && parsed !== null ? parsed : {};
      }
    } catch {
      // ignore corrupt or readonly tmp
    }
    return {};
  }

  _persistDiskSnapshot() {
    try {
      const dir = path.dirname(SNAPSHOT_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(this.diskSnapshot), "utf8");
    } catch {
      // serverless readonly FS fallback silently ignores
    }
  }

  getFresh(key, ttlMs) {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (Date.now() - entry.updatedAt <= ttlMs) {
      return entry.value;
    }
    return null;
  }

  getStale(key) {
    const mem = this.memory.get(key);
    if (mem) return mem.value;
    if (this.diskSnapshot[key] !== undefined) {
      return this.diskSnapshot[key];
    }
    return null;
  }

  set(key, value) {
    this.memory.set(key, { value, updatedAt: Date.now() });
    this.diskSnapshot[key] = value;
    this._persistDiskSnapshot();
    return value;
  }

  invalidate(prefixOrKey) {
    if (!prefixOrKey) {
      this.memory.clear();
      return;
    }
    for (const k of this.memory.keys()) {
      if (k === prefixOrKey || k.startsWith(prefixOrKey)) {
        this.memory.delete(k);
      }
    }
  }

  async getOrLoad(key, ttlMs, loaderFn, fallbackValue) {
    const fresh = this.getFresh(key, ttlMs);
    if (fresh !== null) {
      return { data: fresh, source: "memory_cache" };
    }

    if (this.inflight.has(key)) {
      const data = await this.inflight.get(key);
      return { data, source: "coalesced" };
    }

    const promise = (async () => {
      try {
        const loaded = await loaderFn();
        if (loaded !== undefined && loaded !== null) {
          this.set(key, loaded);
          return loaded;
        }
      } catch (err) {
        const stale = this.getStale(key);
        if (stale !== null) {
          console.warn(`[cache] Returning stale snapshot for "${key}": ${err.message}`);
          return stale;
        }
        if (fallbackValue !== undefined) {
          console.warn(`[cache] Returning seeded fallback for "${key}": ${err.message}`);
          return fallbackValue;
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
      const stale = this.getStale(key);
      return stale !== null ? stale : fallbackValue;
    })();

    this.inflight.set(key, promise);
    const result = await promise;
    return { data: result, source: "origin_or_fallback" };
  }
}

export const cache = new ThreeTierCache();
