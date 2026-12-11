// Jupiter Swap API v2, quote only (server side). We never build or sign a swap here:
// the check shows what a swap would cost, and the user swaps wherever they like.

import "server-only";

const BASE = "https://api.jup.ag/swap/v2";

// Keyless access allows 0.5 requests/second; a free key (JUPITER_API_KEY) allows 1/second.
let last = 0;
async function pace() {
  const gap = process.env.JUPITER_API_KEY ? 1050 : 2100;
  const wait = last + gap - Date.now();
  last = Math.max(Date.now(), last + gap);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

export type JupQuote = {
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps?: number;
  priceImpactPct?: string;
  feeBps?: number;
  feeMint?: string;
  router?: string;
  routePlan?: { swapInfo?: { label?: string } }[];
  errorMessage?: string;
  error?: string;
};

export class JupiterError extends Error {}

export async function quote(inputMint: string, outputMint: string, amountRaw: bigint): Promise<JupQuote> {
  const url = new URL(BASE + "/order");
  url.searchParams.set("inputMint", inputMint);
  url.searchParams.set("outputMint", outputMint);
  url.searchParams.set("amount", amountRaw.toString());
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.JUPITER_API_KEY) headers["x-api-key"] = process.env.JUPITER_API_KEY;
  for (let attempt = 0; ; attempt++) {
    await pace();
    let res: Response;
    try {
      res = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    } catch {
      if (attempt < 2) continue; // dropped connection or timeout: retry
      throw new JupiterError("Jupiter could not be reached. Please try again.");
    }
    const body = (await res.json().catch(() => ({}))) as JupQuote;
    const msg = body.errorMessage ?? body.error ?? "";
    // Jupiter's routers occasionally time out ("Failed to get quotes"); a retry usually works.
    if ((res.status === 429 || res.status >= 500 || /failed to get quotes/i.test(msg)) && attempt < 2) continue;
    if (!res.ok || !body.outAmount) {
      throw new JupiterError(/failed to get quotes|no route/i.test(msg) || !msg ? "Jupiter found no route for this swap right now." : msg);
    }
    return body;
  }
}
