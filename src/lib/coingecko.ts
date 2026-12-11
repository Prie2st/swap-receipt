// Thin CoinGecko API client: server-side only (the key never reaches the browser).
// Includes a simple rate limiter, retries on 429/5xx, and in-memory caches.

import "server-only";

const BASE = "https://pro-api.coingecko.com/api/v3";
export const NETWORK = "solana";

const MAX_PER_SECOND = 8; // Analyst plan allows 500/min; stay comfortably under.
let windowStart = 0;
let usedInWindow = 0;

async function throttle() {
  for (;;) {
    const now = Date.now();
    if (now - windowStart >= 1000) {
      windowStart = now;
      usedInWindow = 0;
    }
    if (usedInWindow < MAX_PER_SECOND) {
      usedInWindow++;
      return;
    }
    await new Promise((r) => setTimeout(r, 1000 - (now - windowStart) + 5));
  }
}

export class CoinGeckoError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function cg<T = unknown>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new CoinGeckoError(500, "COINGECKO_API_KEY is not set on the server.");
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, String(v));

  for (let attempt = 0; ; attempt++) {
    await throttle();
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { "x-cg-pro-api-key": key, accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000), // never hang a whole report on one slow request
      });
    } catch (err) {
      // Dropped connections and timeouts happen; retry them like a 5xx.
      if (attempt < 4) {
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
        continue;
      }
      throw new CoinGeckoError(503, `CoinGecko could not be reached (${err instanceof Error ? err.message : "network error"}).`);
    }
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      continue;
    }
    let msg = `CoinGecko API error ${res.status}`;
    try {
      const body = await res.json();
      msg = body?.status?.error_message ?? body?.error ?? msg;
    } catch {}
    throw new CoinGeckoError(res.status, msg);
  }
}

/** Run async jobs with limited concurrency, preserving order of results. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

// ---------- Typed endpoint helpers ----------

export type WalletTradeLeg = {
  pool_address: string;
  pool_dex: string;
  block_timestamp: string;
  tx_hash: string;
  tx_from_address: string;
  kind: "buy" | "sell";
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  volume_in_usd: string;
  is_anomalous: boolean;
};

type WalletTradesResponse = {
  data: { attributes: WalletTradeLeg }[];
  meta?: { next_cursor?: string | null };
};

/** All trade legs for a wallet between two unix timestamps (seconds), newest first. */
export async function walletTrades(
  address: string,
  fromSec: number,
  toSec: number,
  maxLegs: number,
  onPage?: (count: number) => void,
): Promise<{ legs: WalletTradeLeg[]; truncated: boolean }> {
  const legs: WalletTradeLeg[] = [];
  const WINDOW = 30 * 86400 - 60; // API caps each request window at 30 days
  let windowEnd = toSec;
  while (windowEnd > fromSec) {
    const windowStart = Math.max(fromSec, windowEnd - WINDOW);
    let cursor: string | undefined;
    do {
      const r = await cg<WalletTradesResponse>(`/onchain/networks/${NETWORK}/wallets/${address}/trades`, {
        from: windowStart,
        to: windowEnd,
        per_page: 100,
        cursor,
      });
      for (const d of r.data ?? []) legs.push(d.attributes);
      onPage?.(legs.length);
      if (legs.length >= maxLegs) return { legs: legs.slice(0, maxLegs), truncated: true };
      cursor = r.meta?.next_cursor ?? undefined;
    } while (cursor);
    windowEnd = windowStart;
  }
  return { legs, truncated: false };
}

export type TokenMeta = { address: string; symbol: string; name: string; image?: string | null };
const tokenMetaCache = new Map<string, TokenMeta>();

export async function tokenMeta(addresses: string[]): Promise<Map<string, TokenMeta>> {
  const missing = addresses.filter((a) => !tokenMetaCache.has(a));
  for (let i = 0; i < missing.length; i += 30) {
    const chunk = missing.slice(i, i + 30);
    try {
      const r = await cg<{ data: { attributes: { address: string; symbol: string; name: string; image_url?: string | null } }[] }>(
        `/onchain/networks/${NETWORK}/tokens/multi/${chunk.join(",")}`,
      );
      for (const t of r.data ?? []) {
        const a = t.attributes;
        tokenMetaCache.set(a.address, { address: a.address, symbol: a.symbol, name: a.name, image: a.image_url && a.image_url !== "missing.png" ? a.image_url : null });
      }
    } catch {
      // fall through: unknown tokens get a shortened address as their label
    }
    for (const a of chunk) if (!tokenMetaCache.has(a)) tokenMetaCache.set(a, { address: a, symbol: a.slice(0, 4) + "…", name: "Unknown token" });
  }
  return new Map(addresses.map((a) => [a, tokenMetaCache.get(a)!]));
}

export type RefPool = { address: string; name: string; dex: string; other: string; volume24h: number; liquidity: number };
const refPoolCache = new Map<string, RefPool | null>();

const idToAddress = (id?: string) => (id ? id.replace(/^solana_/, "") : "");

/**
 * The pool we trust for a token's market price: the one with the highest 24h volume
 * among its top pools. (Ranking by liquidity alone is unsafe: some pools report
 * inflated reserves, which we saw pull the SOL chart 2 hours out of date.)
 * `other` is the token it is paired with (usually SOL or USDC).
 */
export async function referencePool(token: string): Promise<RefPool | null> {
  if (refPoolCache.has(token)) return refPoolCache.get(token)!;
  let best: RefPool | null = null;
  try {
    const r = await cg<{
      data: {
        attributes: { address: string; name: string; reserve_in_usd: string; volume_usd: { h24: string } };
        relationships: { dex: { data: { id: string } }; base_token: { data: { id: string } }; quote_token: { data: { id: string } } };
      }[];
    }>(`/onchain/networks/${NETWORK}/tokens/${token}/pools`, { page: 1 });
    for (const p of r.data ?? []) {
      const vol = Number(p.attributes.volume_usd?.h24 ?? 0);
      const liq = Number(p.attributes.reserve_in_usd ?? 0);
      const base = idToAddress(p.relationships?.base_token?.data?.id);
      const quote = idToAddress(p.relationships?.quote_token?.data?.id);
      const other = base === token ? quote : base;
      if (!other || other === token) continue;
      if (!best || vol > best.volume24h)
        best = { address: p.attributes.address, name: p.attributes.name, dex: p.relationships?.dex?.data?.id ?? "", other, volume24h: vol, liquidity: liq };
    }
  } catch {
    best = null;
  }
  refPoolCache.set(token, best);
  return best;
}

/**
 * 1-minute candles [ts, o, h, l, c, v] for `token`, priced in the pool's OTHER token
 * (e.g. a meme coin priced in SOL), covering up to 1000 traded minutes before `beforeSec`.
 */
export async function minuteCandlesRelative(pool: string, token: string, beforeSec: number): Promise<number[][]> {
  const r = await cg<{ data: { attributes: { ohlcv_list: number[][] } } }>(`/onchain/networks/${NETWORK}/pools/${pool}/ohlcv/minute`, {
    aggregate: 1,
    before_timestamp: beforeSec,
    limit: 1000,
    currency: "token",
    token,
  });
  return (r.data?.attributes?.ohlcv_list ?? []).slice().sort((a, b) => a[0] - b[0]);
}

/**
 * Remembers which stretches of a pool's candle history we've already fetched, so
 * each swap's "price just before" lookup reuses earlier downloads where it can.
 * Lookups for one pool are serialised so parallel callers never double-fetch.
 */
type Block = { from: number; to: number; candles: number[][] }; // covers minutes in [from, to]
const stores = new Map<string, { blocks: Block[]; chain: Promise<unknown> }>();

export function lastCandleBefore(pool: string, token: string, minuteStart: number): Promise<number[] | null> {
  const key = pool + "|" + token;
  let st = stores.get(key);
  if (!st) {
    st = { blocks: [], chain: Promise.resolve() };
    stores.set(key, st);
  }
  const store = st;
  const run = async (): Promise<number[] | null> => {
    const want = minuteStart - 1;
    let block = store.blocks.find((b) => b.from <= want && want <= b.to);
    if (!block) {
      const candles = await minuteCandlesRelative(pool, token, want);
      // Fewer than 1000 candles back means we reached the start of the pool's history.
      const from = candles.length < 1000 ? -Infinity : candles[0][0];
      block = { from, to: want, candles };
      store.blocks.push(block);
    }
    for (let i = block.candles.length - 1; i >= 0; i--) if (block.candles[i][0] < minuteStart) return block.candles[i];
    return null;
  };
  const p = store.chain.then(run, run);
  store.chain = p.catch(() => undefined);
  return p;
}
