// The hidden-cost engine.
//
// For every swap a wallet made, value what went in and what came out at the
// market price just BEFORE the swap. The difference is what the swap really cost:
// pool fees, price impact, slippage, routing fees and sandwich attacks.
//
// How "market price just before" is found, for a token at a moment:
//   1. Take the token's most-traded pool and the last 1-minute candle that closed
//      before the swap, priced in the pool's other token (e.g. BONK in SOL).
//      A pool's price only moves when someone trades in it, so that candle is still
//      the pool's price even if it is hours old.
//   2. Convert to dollars with the other token's price at the same moment
//      (found the same way; USDC and USDT are $1).
//   3. If the main pool has no earlier history (it didn't exist yet, e.g. a token that
//      later moved from pump.fun to PumpSwap), use the pool the wallet actually traded in.

import "server-only";
import { lastCandleBefore, mapLimit, referencePool, tokenMeta, walletTrades, type WalletTradeLeg } from "./coingecko";
import type { Breakdown, ProgressEvent, Report, Side, Swap } from "./types";

// Stablecoins valued at exactly $1. Their pools trade within fractions of a cent,
// and pinning them avoids importing noise from whichever pool we would pick.
export const STABLES: Record<string, string> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
};
const WSOL = "So11111111111111111111111111111111111111112";

const MAX_PRICE_AGE_SEC = 24 * 3600; // a pool with no trades for a day is too quiet to trust
const PREFER_FRESHER_AFTER_SEC = 15 * 60; // if the main pool's price is older than this, try the wallet's own pool too
const OUTLIER_PCT = 50; // costs beyond ±50% are shown but not counted in totals
const MAX_LEGS = 1500;

type Emit = (e: ProgressEvent) => void;

type PendingSide = { token: string; amount: number };
type PendingSwap = { txHash: string; ts: number; time: string; legs: WalletTradeLeg[]; ins: PendingSide[]; outs: PendingSide[] };
export type Price = { usd: number; age: number; pool: { address: string; name: string } | null };
type PoolHint = { pool: string; other: string };

/** Join the legs of multi-hop routes back into the one swap the user saw. */
function groupSwaps(legs: WalletTradeLeg[]): PendingSwap[] {
  const byTx = new Map<string, WalletTradeLeg[]>();
  for (const l of legs) {
    if (l.is_anomalous) continue;
    const arr = byTx.get(l.tx_hash);
    if (arr) arr.push(l);
    else byTx.set(l.tx_hash, [l]);
  }
  const swaps: PendingSwap[] = [];
  for (const [txHash, ls] of byTx) {
    const flow = new Map<string, number>();
    const gross = new Map<string, number>();
    for (const l of ls) {
      const a = Number(l.from_token_amount);
      const b = Number(l.to_token_amount);
      flow.set(l.from_token_address, (flow.get(l.from_token_address) ?? 0) - a);
      flow.set(l.to_token_address, (flow.get(l.to_token_address) ?? 0) + b);
      gross.set(l.from_token_address, (gross.get(l.from_token_address) ?? 0) + a);
      gross.set(l.to_token_address, (gross.get(l.to_token_address) ?? 0) + b);
    }
    const ins: PendingSide[] = [];
    const outs: PendingSide[] = [];
    for (const [token, net] of flow) {
      // Intermediate route tokens net out to ~0; ignore the rounding dust.
      if (Math.abs(net) <= Math.max(1e-12, (gross.get(token) ?? 0) * 1e-6)) continue;
      if (net < 0) ins.push({ token, amount: -net });
      else outs.push({ token, amount: net });
    }
    if (!ins.length || !outs.length) continue;
    const time = ls[0].block_timestamp;
    swaps.push({ txHash, ts: Math.floor(Date.parse(time) / 1000), time, legs: ls, ins, outs });
  }
  return swaps.sort((a, b) => b.ts - a.ts);
}

/** Pools this swap traded `token` in, with the token on the other side of each. */
function hintsFor(token: string, legs: WalletTradeLeg[]): PoolHint[] {
  const out: PoolHint[] = [];
  for (const l of legs) {
    if (l.from_token_address === token) out.push({ pool: l.pool_address, other: l.to_token_address });
    else if (l.to_token_address === token) out.push({ pool: l.pool_address, other: l.from_token_address });
  }
  return out;
}

const minuteOf = (ts: number) => ts - (ts % 60);

/**
 * Dollar price of `token` just before `ts`, or null if no trustworthy price exists.
 *
 * `memo` holds FINISHED prices only. Caching in-flight lookups instead deadlocks:
 * two swaps priced in parallel can each wait on the other's unfinished lookup when
 * token A is priced through B's pool and B through A's. Repeating a little work in
 * parallel is cheap (candles are cached underneath); the depth limit stops loops.
 */
export async function usdBefore(token: string, ts: number, hints: PoolHint[], depth = 0, memo = new Map<string, Price | null>()): Promise<Price | null> {
  if (STABLES[token]) return { usd: 1, age: 0, pool: null };
  if (depth > 2) return null;
  const key = `${token}|${minuteOf(ts)}`;
  if (hints.length === 0 && memo.has(key)) return memo.get(key)!;

  const attempt = async (pool: string, other: string, name: string): Promise<Price | null> => {
    const c = await lastCandleBefore(pool, token, minuteOf(ts));
    if (!c) return null;
    const age = Math.max(0, ts - (c[0] + 60)); // seconds from candle close to the swap
    if (age > MAX_PRICE_AGE_SEC) return null;
    const otherUsd = await usdBefore(other, ts, [], depth + 1, memo);
    if (!otherUsd) return null;
    return { usd: c[4] * otherUsd.usd, age, pool: { address: pool, name } };
  };

  const best = await (async () => {
    const ref = await referencePool(token);
    let best = ref ? await attempt(ref.address, ref.other, ref.name).catch(() => null) : null;
    if (!best || best.age > PREFER_FRESHER_AFTER_SEC) {
      for (const h of hints) {
        if (h.pool === ref?.address) continue;
        const alt = await attempt(h.pool, h.other, "pool you traded in").catch(() => null);
        if (alt && (!best || alt.age < best.age)) best = alt;
      }
    }
    return best;
  })();
  if (hints.length === 0) memo.set(key, best);
  return best;
}

export async function buildReport(wallet: string, days: number, emit: Emit): Promise<Report> {
  const toSec = Math.floor(Date.now() / 1000) - 60; // API rejects timestamps in the future
  const fromSec = toSec - days * 86400;

  emit({ type: "progress", stage: "Fetching your swaps" });
  const { legs, truncated } = await walletTrades(wallet, fromSec, toSec, MAX_LEGS, (n) => emit({ type: "progress", stage: "Fetching your swaps", done: n }));
  const pending = groupSwaps(legs);

  const allTokens = [...new Set(pending.flatMap((s) => [...s.ins, ...s.outs].map((x) => x.token)))];
  emit({ type: "progress", stage: "Looking up tokens" });
  const meta = await tokenMeta(allTokens);

  const memo = new Map<string, Price | null>();
  let done = 0;
  emit({ type: "progress", stage: "Finding the market price at each swap", done, total: pending.length });

  const swaps: Swap[] = await mapLimit(pending, 6, async (s) => {
    const price = async (p: PendingSide): Promise<Side> => {
      const r = await usdBefore(p.token, s.ts, hintsFor(p.token, s.legs), 0, memo).catch(() => null);
      return { token: p.token, amount: p.amount, priceUsd: r?.usd ?? null, priceAgeSec: r?.age ?? null, valueUsd: r ? r.usd * p.amount : null, pool: r?.pool ?? null };
    };
    const ins = await Promise.all(s.ins.map(price));
    const outs = await Promise.all(s.outs.map(price));
    done++;
    if (done % 5 === 0 || done === pending.length) emit({ type: "progress", stage: "Finding the market price at each swap", done, total: pending.length });

    const dexes = [...new Set(s.legs.map((l) => l.pool_dex))];
    const base = { txHash: s.txHash, time: s.time, dexes, hops: s.legs.length, ins, outs };
    const missing = [...ins, ...outs].filter((x) => x.valueUsd === null);
    if (missing.length) {
      const names = missing.map((x) => meta.get(x.token)?.symbol ?? x.token.slice(0, 4)).join(", ");
      return {
        ...base,
        valueInUsd: null,
        valueOutUsd: null,
        costUsd: null,
        costPct: null,
        status: "unpriced" as const,
        note: `No market price for ${names} before this swap. Usually this means the swap happened in the first minute the token ever traded, or its pools had been silent for over a day.`,
      };
    }
    const vin = ins.reduce((a, x) => a + x.valueUsd!, 0);
    const vout = outs.reduce((a, x) => a + x.valueUsd!, 0);
    const cost = vin - vout;
    const pct = vin > 0 ? (cost / vin) * 100 : 0;
    const outlier = Math.abs(pct) > OUTLIER_PCT;
    return {
      ...base,
      valueInUsd: vin,
      valueOutUsd: vout,
      costUsd: cost,
      costPct: pct,
      status: outlier ? ("outlier" as const) : ("ok" as const),
      note: outlier ? "The gap to the market price is over 50%, so this may be a pricing error rather than a real cost. Shown, but not counted in totals." : undefined,
    };
  });

  const counted = swaps.filter((s) => s.status === "ok");
  const volumeUsd = counted.reduce((a, s) => a + s.valueInUsd!, 0);
  const costUsd = counted.reduce((a, s) => a + s.costUsd!, 0);

  const group = (keyOf: (s: Swap) => { key: string; label: string }): Breakdown[] => {
    const m = new Map<string, Breakdown>();
    for (const s of counted) {
      const { key, label } = keyOf(s);
      const b = m.get(key) ?? { key, label, swaps: 0, volumeUsd: 0, costUsd: 0, costPct: 0 };
      b.swaps++;
      b.volumeUsd += s.valueInUsd!;
      b.costUsd += s.costUsd!;
      m.set(key, b);
    }
    return [...m.values()].map((b) => ({ ...b, costPct: b.volumeUsd ? (b.costUsd / b.volumeUsd) * 100 : 0 })).sort((a, b) => b.costUsd - a.costUsd);
  };

  const byDex = group((s) => (s.dexes.length > 1 ? { key: "multi-route", label: "Multi-pool routes" } : { key: s.dexes[0], label: s.dexes[0] }));
  // File each swap under the token that was actually being traded: a SOL → BONK swap counts as BONK.
  const byToken = group((s) => {
    const sides = [...s.ins, ...s.outs].map((x) => x.token);
    const k = sides.find((t) => !STABLES[t] && t !== WSOL) ?? sides.find((t) => !STABLES[t]) ?? sides[0];
    return { key: k, label: meta.get(k)?.symbol ?? k.slice(0, 4) };
  });

  return {
    wallet,
    fromIso: new Date(fromSec * 1000).toISOString(),
    toIso: new Date(toSec * 1000).toISOString(),
    generatedAt: new Date().toISOString(),
    truncated,
    totals: {
      swaps: swaps.length,
      counted: counted.length,
      unpriced: swaps.filter((s) => s.status === "unpriced").length,
      outliers: swaps.filter((s) => s.status === "outlier").length,
      volumeUsd,
      costUsd,
      costPct: volumeUsd ? (costUsd / volumeUsd) * 100 : 0,
      worseThanMarket: counted.filter((s) => s.costUsd! > 0).length,
      betterThanMarket: counted.filter((s) => s.costUsd! < 0).length,
    },
    byDex,
    byToken,
    swaps,
    tokens: Object.fromEntries(meta),
    method: [
      "Swaps come from CoinGecko's onchain wallet trades. Legs that share a transaction are joined into the one swap you made.",
      "Each token is priced from its highest-volume pool: the close of the last 1-minute candle before your swap, in the token it's paired with (often SOL), converted to dollars at that same moment.",
      "A pool's price only changes when someone trades in it, so an older candle is still its price. Prices more than a day old are not used. If the main pool didn't exist yet, we use the pool you traded in.",
      "USDC and USDT are valued at exactly $1.",
      `Hidden cost = market value of what you gave − market value of what you got. Swaps beyond ±${OUTLIER_PCT}% are shown but not counted.`,
      "Solana network and priority fees are not included.",
    ],
  };
}
