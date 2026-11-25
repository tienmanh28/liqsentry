/**
 * Per-client token bucket, in memory (the API is stateless: a restart forgets it, which only ever lets a client through).
 * `burst` tokens, refilled at `perMinute`/60 per second. The table is capped: when it is full a new client first evicts buckets that
 * are back at full burst (they carry no information), then the least recently used one.
 */
export type TakeResult = { ok: true } | { ok: false; retryAfterSec: number };
export type BucketOptions = { burst: number; perMinute: number; now?: () => number; maxClients?: number };

export class TokenBuckets {
  private readonly burst: number;
  private readonly perMs: number;
  private readonly now: () => number;
  private readonly max: number;
  private readonly table = new Map<string, { tokens: number; at: number }>();

  constructor(o: BucketOptions) {
    this.burst = o.burst;
    this.perMs = o.perMinute / 60_000;
    this.now = o.now ?? Date.now;
    this.max = o.maxClients ?? 10_000;
  }

  size(): number {
    return this.table.size;
  }

  /** a refusal always has tokens < 1, so Retry-After is at least one whole second */
  take(key: string): TakeResult {
    const now = this.now();
    const prev = this.table.get(key);
    if (prev === undefined && this.table.size >= this.max) this.evict(now);
    const tokens = prev === undefined ? this.burst : Math.min(this.burst, prev.tokens + (now - prev.at) * this.perMs);
    const ok = tokens >= 1;
    this.table.delete(key); // re-insert: Map order is least recently used first
    this.table.set(key, { tokens: ok ? tokens - 1 : tokens, at: now });
    return ok ? { ok: true } : { ok: false, retryAfterSec: Math.ceil((1 - tokens) / this.perMs / 1000) };
  }

  private evict(now: number): void {
    for (const [k, v] of this.table) if (v.tokens + (now - v.at) * this.perMs >= this.burst) this.table.delete(k);
    for (const k of this.table.keys()) {
      if (this.table.size < this.max) break;
      this.table.delete(k);
    }
  }
}
