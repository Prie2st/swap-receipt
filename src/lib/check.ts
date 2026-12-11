// "Before you swap": the hidden cost of a swap you haven't made yet.
//
// We ask Jupiter for a live quote, then value both sides at the market price right
// now, found exactly the way Swap Receipt prices past swaps (the token's busiest
// genuine pool, last completed minute, converted to dollars at this moment).
// Quoting the same swap at half and double the size shows how much of the cost is
// down to trade size, which is the part a trader can actually control.

import "server-only";
import { cg, NETWORK } from "./coingecko";
import { STABLES, usdBefore } from "./engine";
import { quote, JupiterError, type JupQuote } from "./jupiter";
import type { CheckResult, CheckSize } from "./types";

type TokenRow = { address: string; symbol: string; name: string; decimals: number; price_usd: string | null; image_url: string | null };

export class CheckError extends Error {}

async function tokens(mints: string[]) {
  const r = await cg<{ data: { attributes: TokenRow }[] }>(`/onchain/networks/${NETWORK}/tokens/multi/${mints.join(",")}`);
  const m = new Map((r.data ?? []).map((t) => [t.attributes.address, t.attributes]));
  return mints.map((a) => m.get(a) ?? null);
}

/** Market price right now, same method as past swaps; falls back to CoinGecko's token price. */
async function marketUsd(mint: string, fallback: string | null) {
  if (STABLES[mint]) return { usd: 1, source: "stablecoin, $1", ageSec: 0 };
  const now = Math.floor(Date.now() / 1000);
  const p = await usdBefore(mint, now, []).catch(() => null);
  if (p) return { usd: p.usd, source: p.pool?.name ?? "CoinGecko", ageSec: p.age };
  if (fallback && Number(fallback) > 0) return { usd: Number(fallback), source: "CoinGecko token price", ageSec: null };
  return null;
}

export async function checkSwap(inputMint: string, outputMint: string, amountUi: number): Promise<CheckResult> {
  if (inputMint === outputMint) throw new CheckError("Pick two different tokens.");
  const [tin, tout] = await tokens([inputMint, outputMint]);
  if (!tin || !tout) throw new CheckError("CoinGecko doesn't know one of these tokens on Solana.");
  const [pin, pout] = await Promise.all([marketUsd(inputMint, tin.price_usd), marketUsd(outputMint, tout.price_usd)]);
  if (!pin || !pout) throw new CheckError("No reliable market price for one of these tokens right now.");

  const scale = (n: number, d: number) => BigInt(Math.max(1, Math.round(n * 10 ** d)));
  const multipliers = [0.5, 1, 2];
  const sizes: CheckSize[] = [];
  let firstError: string | null = null;
  for (const m of multipliers) {
    const amt = amountUi * m;
    let q: JupQuote;
    try {
      q = await quote(inputMint, outputMint, scale(amt, tin.decimals));
    } catch (e) {
      if (m === 1) throw new CheckError(e instanceof JupiterError ? e.message : "Couldn't get a quote from Jupiter.");
      firstError ??= e instanceof Error ? e.message : null;
      continue;
    }
    const inUi = Number(q.inAmount) / 10 ** tin.decimals;
    const outUi = Number(q.outAmount) / 10 ** tout.decimals;
    const minOutUi = Number(q.otherAmountThreshold) / 10 ** tout.decimals;
    const valueIn = inUi * pin.usd;
    const valueOut = outUi * pout.usd;
    const cost = valueIn - valueOut;
    sizes.push({
      multiplier: m,
      amountIn: inUi,
      amountOut: outUi,
      minOut: minOutUi,
      valueInUsd: valueIn,
      valueOutUsd: valueOut,
      costUsd: cost,
      costPct: valueIn > 0 ? (cost / valueIn) * 100 : 0,
      worstCaseCostPct: valueIn > 0 ? ((valueIn - minOutUi * pout.usd) / valueIn) * 100 : 0,
      priceImpactPct: q.priceImpactPct !== undefined ? Math.abs(Number(q.priceImpactPct)) * 100 : null,
      feeBps: q.feeBps ?? null,
      slippageBps: q.slippageBps ?? null,
      router: q.router ?? null,
      route: [...new Set((q.routePlan ?? []).map((r) => r.swapInfo?.label).filter((x): x is string => !!x))],
    });
  }

  const main = sizes.find((s) => s.multiplier === 1)!;
  const half = sizes.find((s) => s.multiplier === 0.5);
  const double = sizes.find((s) => s.multiplier === 2);

  // Plain-English verdict.
  const verdict: CheckResult["verdict"] = main.costPct <= 0.5 ? "good" : main.costPct <= 2 ? "ok" : "bad";
  const notes: string[] = [];
  if (main.costPct < 0) notes.push("This quote is slightly better than the market price, usually because the market just moved.");
  const splitSaving = half ? main.costUsd - 2 * half.costUsd : 0;
  if (half && splitSaving >= 1 && main.costPct - half.costPct >= 0.1)
    notes.push(`Size matters here: half this amount costs ${half.costPct.toFixed(2)}% instead of ${main.costPct.toFixed(2)}%. Swapping in two halves, a little apart, could save about $${splitSaving.toFixed(2)}.`);
  if (double && double.costPct - main.costPct > 0.5) notes.push(`Doubling it would cost ${double.costPct.toFixed(2)}%: the pools for this pair get thin quickly.`);
  if (main.feeBps && main.feeBps >= 10) notes.push(`Includes a ${(main.feeBps / 100).toFixed(2)}% routing fee.`);
  if (main.worstCaseCostPct - main.costPct > 0.5)
    notes.push(`With slippage, you could get up to ${(main.worstCaseCostPct - main.costPct).toFixed(2)}% less than quoted if the price moves before your swap lands.`);
  if (verdict === "bad" && notes.length === 0) notes.push("This token trades thinly, so even small swaps move its price.");

  return {
    input: { mint: inputMint, symbol: tin.symbol, name: tin.name, image: tin.image_url && tin.image_url !== "missing.png" ? tin.image_url : null, priceUsd: pin.usd, priceSource: pin.source },
    output: { mint: outputMint, symbol: tout.symbol, name: tout.name, image: tout.image_url && tout.image_url !== "missing.png" ? tout.image_url : null, priceUsd: pout.usd, priceSource: pout.source },
    sizes,
    verdict,
    notes,
    quotedAt: new Date().toISOString(),
  };
}
