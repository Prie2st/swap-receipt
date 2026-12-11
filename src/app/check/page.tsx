"use client";

import Link from "next/link";
import { useState } from "react";
import type { CheckResult, CheckSize } from "@/lib/types";
import { amount as fmtAmount, pct, shortAddr, usd } from "@/lib/format";

// Popular Solana tokens (mints verified against CoinGecko). Any other token can be pasted.
const TOKENS = [
  { mint: "So11111111111111111111111111111111111111112", symbol: "SOL" },
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC" },
  { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT" },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP" },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK" },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF" },
  { mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv", symbol: "PENGU" },
  { mint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", symbol: "TRUMP" },
  { mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump", symbol: "FARTCOIN" },
  { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", symbol: "POPCAT" },
  { mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", symbol: "JTO" },
  { mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", symbol: "PYTH" },
  { mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", symbol: "RAY" },
  { mint: "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux", symbol: "HNT" },
  { mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB", symbol: "TSLAx (Tesla)" },
  { mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", symbol: "NVDAx (Nvidia)" },
  { mint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W", symbol: "SPYx (S&P 500)" },
];
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CUSTOM = "custom";

function TokenField({ label, mint, setMint }: { label: string; mint: string; setMint: (m: string) => void }) {
  const known = TOKENS.some((t) => t.mint === mint);
  const [custom, setCustom] = useState(!known && mint !== "");
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted">{label}</label>
      <select
        value={custom ? CUSTOM : mint}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setCustom(true);
            setMint("");
          } else {
            setCustom(false);
            setMint(e.target.value);
          }
        }}
        className="w-full rounded-xl bg-ink px-3 py-3 font-medium outline-none ring-accent/60 focus:ring-2"
      >
        {TOKENS.map((t) => (
          <option key={t.mint} value={t.mint}>
            {t.symbol}
          </option>
        ))}
        <option value={CUSTOM}>Other token (paste address)…</option>
      </select>
      {custom && (
        <input
          autoFocus
          value={mint}
          onChange={(e) => setMint(e.target.value.trim())}
          placeholder="Paste a Solana token address"
          spellCheck={false}
          className="mt-2 w-full rounded-xl bg-ink px-3 py-2.5 font-mono text-xs outline-none ring-accent/60 placeholder:font-sans focus:ring-2"
        />
      )}
    </div>
  );
}

const VERDICT = {
  good: { label: "Fair price", cls: "bg-gain/15 text-gain", line: "This swap costs very little versus the market. Go ahead." },
  ok: { label: "Noticeable cost", cls: "bg-[#f5b942]/15 text-[#f5b942]", line: "You'd lose a noticeable slice to fees and price impact. Check the tips below." },
  bad: { label: "Expensive", cls: "bg-loss/15 text-loss", line: "This swap would cost a lot versus the market. Consider a smaller size or another route." },
} as const;

export default function CheckPage() {
  const [inMint, setInMint] = useState(TOKENS[0].mint);
  const [outMint, setOutMint] = useState(TOKENS[1].mint);
  const [amountText, setAmountText] = useState("1");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const amt = Number(amountText.replace(/,/g, ""));
    if (!BASE58.test(inMint) || !BASE58.test(outMint)) return setError("Pick both tokens, or paste valid token addresses.");
    if (!(amt > 0)) return setError("Enter how much you want to swap.");
    setError(null);
    setLoading(true);
    setResult(null);
    try {
      const r = await (await fetch(`/api/check?in=${inMint}&out=${outMint}&amount=${amt}`)).json();
      if (r.error) throw new Error(r.error);
      setResult(r);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const flip = () => {
    setInMint(outMint);
    setOutMint(inMint);
    setResult(null);
  };

  const main = result?.sizes.find((s) => s.multiplier === 1);

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pb-20">
      <header className="flex items-center justify-between py-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-paper font-mono text-sm text-paper-ink">≡</span>
          Swap Receipt
        </Link>
        <nav className="flex gap-5 text-sm text-muted">
          <Link href="/" className="hover:text-white">
            My receipt
          </Link>
          <span className="text-white">Before you swap</span>
        </nav>
      </header>

      <section className="pt-8 pb-8 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          See the hidden cost <span className="text-accent">before</span> you swap.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted text-pretty">
          We get a live quote from Jupiter and compare it with CoinGecko&apos;s market price, the same way your receipt prices past swaps. Then we
          check half and double the size, so you can see if your trade is too big for the pools.
        </p>
      </section>

      <form onSubmit={run} className="mx-auto max-w-3xl rounded-2xl border border-line bg-panel p-4 shadow-2xl shadow-black/40">
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_1.1fr_auto_1fr]">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted" htmlFor="amt">
              Amount
            </label>
            <input
              id="amt"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.,]/g, ""))}
              className="num w-full rounded-xl bg-ink px-3 py-3 text-lg font-semibold outline-none ring-accent/60 focus:ring-2"
            />
          </div>
          <TokenField label="You swap" mint={inMint} setMint={(m) => (setInMint(m), setResult(null))} />
          <button type="button" onClick={flip} className="mb-0.5 h-11 rounded-xl border border-line px-3 text-muted hover:text-white" aria-label="Swap direction">
            ⇄
          </button>
          <TokenField label="For" mint={outMint} setMint={(m) => (setOutMint(m), setResult(null))} />
        </div>
        <button type="submit" disabled={loading} className="mt-4 w-full rounded-xl bg-paper px-5 py-3 font-semibold text-paper-ink hover:bg-white disabled:opacity-60">
          {loading ? "Getting 3 quotes from Jupiter…" : "Check this swap"}
        </button>
        <p className="mt-2 text-center text-xs text-muted">Read-only. Nothing is signed or sent; swap wherever you like afterwards.</p>
      </form>

      {error && (
        <div className="mx-auto mt-6 max-w-3xl rounded-xl border border-loss/40 bg-loss/10 px-4 py-3 text-sm text-loss" role="alert">
          {error}
        </div>
      )}

      {result && main && (
        <section className="mx-auto mt-10 grid max-w-4xl items-start gap-6 md:grid-cols-[minmax(0,360px)_1fr]">
          <div className="receipt-edge rounded-t-xl bg-paper px-6 pt-6 font-mono text-paper-ink shadow-2xl shadow-black/50">
            <p className="text-center text-xs tracking-[0.3em]">SWAP PREVIEW</p>
            <p className="mt-1 text-center text-xs opacity-70">{new Date(result.quotedAt).toUTCString()}</p>
            <div className="my-4 border-t border-dashed border-paper-ink/40" />
            <Row k="You give" v={`${fmtAmount(main.amountIn)} ${result.input.symbol}`} />
            <Row k="Worth at market" v={usd(main.valueInUsd)} muted />
            <Row k="You get" v={`${fmtAmount(main.amountOut)} ${result.output.symbol}`} />
            <Row k="Worth at market" v={usd(main.valueOutUsd)} muted />
            <div className="my-4 border-t border-dashed border-paper-ink/40" />
            <div className="flex items-end justify-between">
              <span className="text-sm font-semibold">HIDDEN COST</span>
              <span className={`num text-3xl font-bold ${main.costUsd > 0.005 ? "text-[#c2321f]" : "text-[#13804f]"}`}>{usd(main.costUsd)}</span>
            </div>
            <p className="num mt-1 text-right text-xs opacity-70">{pct(main.costPct)} of what you give</p>
            {main.worstCaseCostPct - main.costPct > 0.05 && (
              <p className="num mt-1 text-right text-xs opacity-70">Worst case with slippage: {pct(main.worstCaseCostPct)}</p>
            )}
            <div className="my-4 border-t border-dashed border-paper-ink/40" />
            <p className="text-center text-[10px] leading-relaxed opacity-60">
              Quote: Jupiter{main.router ? ` (${main.router})` : ""}
              {main.route.length ? ` via ${main.route.join(" → ")}` : ""}
              <br />
              Market: CoinGecko · {result.input.priceSource} / {result.output.priceSource}
            </p>
          </div>

          <div className="space-y-4">
            <div className={`rounded-2xl px-5 py-4 ${VERDICT[result.verdict].cls}`}>
              <p className="text-lg font-semibold">{VERDICT[result.verdict].label}</p>
              <p className="mt-0.5 text-sm text-white/80">{VERDICT[result.verdict].line}</p>
            </div>

            <div className="rounded-2xl border border-line bg-panel p-5">
              <h2 className="text-sm font-semibold text-muted">How size changes the cost</h2>
              <div className="mt-3 space-y-2.5">
                {result.sizes.map((s) => (
                  <SizeRow key={s.multiplier} s={s} max={Math.max(...result.sizes.map((x) => Math.abs(x.costPct)), 0.05)} sym={result.input.symbol} />
                ))}
              </div>
            </div>

            {result.notes.length > 0 && (
              <ul className="space-y-2 rounded-2xl border border-line bg-panel p-5 text-sm">
                {result.notes.map((n) => (
                  <li key={n} className="flex gap-2">
                    <span className="text-accent">→</span>
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-2">
              <a
                href={`https://jup.ag/swap/${result.input.mint}-${result.output.mint}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg bg-paper px-4 py-2.5 text-sm font-semibold text-paper-ink hover:bg-white"
              >
                Swap on Jupiter ↗
              </a>
              <Link href="/" className="rounded-lg border border-line px-4 py-2.5 text-sm hover:bg-white/5">
                See what your past swaps cost
              </Link>
            </div>
            <p className="text-xs text-muted">
              {result.input.symbol}: {shortAddr(result.input.mint)} · {result.output.symbol}: {shortAddr(result.output.mint)}. Quotes change by the
              second; this is a snapshot, not a promise.
            </p>
          </div>
        </section>
      )}

      <footer className="mt-24 flex flex-col items-center gap-2 border-t border-line pt-8 text-center text-xs text-muted">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="hover:text-white">
          Data by CoinGecko API
        </a>
        <p>Quotes by Jupiter. Built for the Long Tail hackathon on Solana. Not financial advice.</p>
      </footer>
    </main>
  );
}

function Row({ k, v, muted }: { k: string; v: string; muted?: boolean }) {
  return (
    <div className={`num flex justify-between py-0.5 text-sm ${muted ? "pl-3 text-xs opacity-60" : ""}`}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}

function SizeRow({ s, max, sym }: { s: CheckSize; max: number; sym: string }) {
  const label = s.multiplier === 1 ? "Your size" : s.multiplier < 1 ? "Half" : "Double";
  return (
    <div className="grid grid-cols-[minmax(0,8.5rem)_1fr_auto] items-center gap-3 text-sm">
      <span className={s.multiplier === 1 ? "font-semibold" : "text-muted"}>
        {label}
        <span className="num ml-1 text-xs text-muted">
          {fmtAmount(s.amountIn)} {sym}
        </span>
      </span>
      <div className="h-2 rounded-full bg-ink">
        <div className={`h-full rounded-full ${s.costPct > 0 ? "bg-loss" : "bg-gain"}`} style={{ width: `${Math.max(2, (Math.abs(s.costPct) / max) * 100)}%` }} />
      </div>
      <span className="num w-28 text-right">
        <span className={s.costPct > 0 ? "text-loss" : "text-gain"}>{pct(s.costPct)}</span>
        <span className="ml-1.5 text-xs text-muted">{usd(s.costUsd)}</span>
      </span>
    </div>
  );
}
