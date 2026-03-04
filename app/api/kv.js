/**
 * Persistent storage via Upstash Redis (REST client).
 * 
 * Data model:
 *  - Sorted set "litterbox:transfers" — score = timestamp, member = JSON
 *  - Sorted set "litterbox:balances" — periodic balance snapshots
 * 
 * Optimizations:
 *  - Batched writes: single ZADD call for all transfers (~1 command vs ~15)
 *  - Read cache: history reads cached in-memory for 5 min (1000 users = 1 Redis read)
 *  - Graceful degradation: returns null if env vars missing
 * 
 * Env vars: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
 * (Also supports KV_REST_API_URL/KV_REST_API_TOKEN as fallback)
 */

let redis = null;

function getRedis() {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;

  redis = {
    async cmd(...args) {
      const res = await fetch(`${url}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      return json.result;
    },
  };
  return redis;
}

/* ————————————— In-memory read cache ————————————— */
const _rc = new Map();
function getCached(k) {
  const e = _rc.get(k);
  if (!e || Date.now() > e.x) { _rc.delete(k); return null; }
  return e.d;
}
function setReadCache(k, d, ttl = 5 * 60 * 1000) {
  _rc.set(k, { d, x: Date.now() + ttl });
}

/* ————————————— Writes (batched) ————————————— */

export async function storeTransfers(transfers) {
  const db = getRedis();
  if (!db || !transfers.length) return;
  try {
    const args = ["ZADD", "litterbox:transfers"];
    for (const tx of transfers) {
      args.push(tx.time, JSON.stringify(tx));
    }
    await db.cmd(...args);
  } catch (e) {
    console.error("Redis storeTransfers:", e.message);
  }
}

export async function storeBalanceSnapshot(balance) {
  const db = getRedis();
  if (!db) return;
  try {
    const now = Date.now();
    await db.cmd("ZADD", "litterbox:balances", now, JSON.stringify({ balance, time: now }));
  } catch (e) {
    console.error("Redis storeBalanceSnapshot:", e.message);
  }
}

/* ————————————— Reads (cached) ————————————— */

function parseMembers(raw) {
  if (!raw || !raw.length) return [];
  return raw.map((item) => {
    if (typeof item === "string") {
      try { return JSON.parse(item); } catch { return null; }
    }
    return item;
  }).filter(Boolean);
}

export async function getTransfers(fromTime, toTime) {
  const db = getRedis();
  if (!db) return null;

  const cacheKey = `tx:${fromTime}:${toTime}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  try {
    const raw = await db.cmd("ZRANGEBYSCORE", "litterbox:transfers", fromTime, toTime);
    const result = parseMembers(raw);
    setReadCache(cacheKey, result);
    return result;
  } catch (e) {
    console.error("Redis getTransfers:", e.message);
    return null;
  }
}

export async function getBalanceSnapshots(fromTime, toTime) {
  const db = getRedis();
  if (!db) return null;

  const cacheKey = `bal:${fromTime}:${toTime}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  try {
    const raw = await db.cmd("ZRANGEBYSCORE", "litterbox:balances", fromTime, toTime);
    const result = parseMembers(raw);
    setReadCache(cacheKey, result);
    return result;
  } catch (e) {
    console.error("Redis getBalanceSnapshots:", e.message);
    return null;
  }
}

export function kvAvailable() {
  return !!getRedis();
}
