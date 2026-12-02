export const usd = (n: number, digits?: number) => {
  const abs = Math.abs(n);
  const d = digits ?? (abs >= 1000 ? 0 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4);
  return (n < 0 ? "−$" : "$") + abs.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};

export const pct = (n: number, digits = 2) => {
  const s = Math.abs(n).toFixed(digits);
  return (n < 0 && Number(s) !== 0 ? "−" : "") + s + "%";
};

export const amount = (n: number) => {
  const abs = Math.abs(n);
  if (abs === 0) return "0";
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (abs >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 3 });
  return n.toPrecision(3);
};

export const shortAddr = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

export const dexLabel = (id: string) =>
  ({
    "raydium-clmm": "Raydium CLMM",
    raydium: "Raydium AMM",
    "raydium-cp": "Raydium CPMM",
    orca: "Orca",
    meteora: "Meteora DLMM",
    "meteora-damm-v2": "Meteora DAMM v2",
    "meteora-damm": "Meteora DAMM",
    pumpswap: "PumpSwap",
    "pump-fun": "Pump.fun",
    "pancakeswap-v3-solana": "PancakeSwap v3",
    humidifi: "HumidiFi",
    zerofi: "ZeroFi",
    "multi-route": "Multi-pool routes",
  })[id] ?? id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const timeAgo = (iso: string) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + "m ago";
  if (s < 86400) return Math.round(s / 3600) + "h ago";
  return Math.round(s / 86400) + "d ago";
};
