// Shared between server (report builder) and browser (UI).

export type TokenInfo = { address: string; symbol: string; name: string; image?: string | null };

export type Side = {
  token: string; // mint address
  amount: number;
  priceUsd: number | null; // market price just before the swap
  priceAgeSec: number | null; // how old the price candle was vs the swap
  valueUsd: number | null;
  pool: { address: string; name: string } | null; // where the price came from (null for $1 stablecoins)
};

export type SwapStatus =
  | "ok" // priced reliably
  | "unpriced" // no trustworthy market price for one side
  | "outlier"; // priced, but cost looks implausible: shown, not counted

export type Swap = {
  txHash: string;
  time: string; // ISO
  dexes: string[];
  hops: number;
  ins: Side[];
  outs: Side[];
  valueInUsd: number | null;
  valueOutUsd: number | null;
  costUsd: number | null; // positive = you lost value vs market, negative = you beat the market
  costPct: number | null;
  status: SwapStatus;
  note?: string;
};

export type Breakdown = { key: string; label: string; swaps: number; volumeUsd: number; costUsd: number; costPct: number };

export type Report = {
  wallet: string;
  fromIso: string;
  toIso: string;
  generatedAt: string;
  truncated: boolean;
  totals: {
    swaps: number;
    counted: number;
    unpriced: number;
    outliers: number;
    volumeUsd: number;
    costUsd: number;
    costPct: number;
    worseThanMarket: number;
    betterThanMarket: number;
  };
  byDex: Breakdown[];
  byToken: Breakdown[];
  swaps: Swap[]; // newest first
  tokens: Record<string, TokenInfo>;
  method: string[];
};

export type ProgressEvent =
  | { type: "progress"; stage: string; done?: number; total?: number }
  | { type: "result"; report: Report }
  | { type: "error"; message: string };

// ---- "Before you swap" check ----

export type CheckToken = { mint: string; symbol: string; name: string; image: string | null; priceUsd: number; priceSource: string };

export type CheckSize = {
  multiplier: number; // 0.5, 1 or 2 times the amount asked about
  amountIn: number;
  amountOut: number;
  minOut: number; // after slippage
  valueInUsd: number;
  valueOutUsd: number;
  costUsd: number;
  costPct: number;
  worstCaseCostPct: number; // if only the minimum output arrives
  priceImpactPct: number | null;
  feeBps: number | null;
  slippageBps: number | null;
  router: string | null;
  route: string[];
};

export type CheckResult = {
  input: CheckToken;
  output: CheckToken;
  sizes: CheckSize[];
  verdict: "good" | "ok" | "bad";
  notes: string[];
  quotedAt: string;
};
