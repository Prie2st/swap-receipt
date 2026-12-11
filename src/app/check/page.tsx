"use client";

import Link from "next/link";
import { useState } from "react";
import type { CheckResult, CheckSize } from "@/lib/types";
import { Badge, SiteFooter, SiteHeader } from "@/components/Chrome";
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
  const id = `tok-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[12px] font-medium leading-4 text-ink-subtle">
        {label}
      </label>
      <select
        id={id}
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
        className="h-10 w-full cursor-pointer rounded-full border border-hairline-strong bg-canvas px-4 text-[14px] font-medium text-ink-strong shadow-ring outline-none hover:bg-surface"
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
          aria-label={`${label}: token address`}
          spellCheck={false}
          className="addr mt-2 h-9 w-full rounded-md border border-control-border bg-canvas px-3 font-mono text-[12px] text-ink-strong outline-none placeholder:font-sans placeholder:text-[13px] placeholder:text-ink-subtle"
        />
      )}
    </div>
  );
}

const VERDICT = {
  good: { label: "Fair price", tone: "success", line: "This swap costs very little versus the market. Go ahead." },
  ok: { label: "Noticeable cost", tone: "warning", line: "You'd lose a noticeable slice to fees and price impact. Check the tips below." },
  bad: { label: "Expensive", tone: "danger", line: "This swap would cost a lot versus the market. Consider a smaller size or another route." },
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
    <>
      <SiteHeader active="check" />
      <main className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        <section className="pt-16 pb-10 text-center sm:pt-24">
          <h1 className="mx-auto max-w-3xl text-[clamp(2.25rem,1.4rem+3vw,3.5rem)] font-medium leading-[1.05] tracking-[-0.035em] text-ink-strong text-balance">
            See the hidden cost before you swap.
          </h1>
          <p className="mx-auto mt-5 max-w-[620px] text-[18px] leading-7 tracking-[-0.01em] text-ink-subtle text-pretty">
            We get a live quote from Jupiter and compare it with CoinGecko&apos;s market price, the same way your receipt prices past swaps.
            Then we check half and double the size, so you can see if your trade is too big for the pools.
          </p>
        </section>

        <form onSubmit={run} className="mx-auto max-w-[760px] rounded-xl bg-canvas p-4 shadow-md sm:p-5">
          {/* Banking-style amount well: label, large tabular value, token selector pills. */}
          <div className="rounded-xl bg-surface-2 p-4">
            <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)_auto_minmax(0,11rem)]">
              <div className="min-w-0">
                <label htmlFor="amt" className="mb-1.5 block text-[12px] font-medium leading-4 text-ink-subtle">
                  Amount
                </label>
                <input
                  id="amt"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountText}
                  onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.,]/g, ""))}
                  className="num h-10 w-full bg-transparent text-[28px] font-medium leading-9 tracking-[-0.02em] text-ink-strong outline-none"
                />
              </div>
              <TokenField label="You swap" mint={inMint} setMint={(m) => (setInMint(m), setResult(null))} />
              <button
                type="button"
                onClick={flip}
                className="grid h-10 w-10 place-items-center self-end rounded-full border border-hairline-strong bg-canvas text-ink-subtle hover:bg-surface hover:text-ink-strong"
                aria-label="Swap direction"
              >
                ⇄
              </button>
              <TokenField label="For" mint={outMint} setMint={(m) => (setOutMint(m), setResult(null))} />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className="mt-4 h-10 w-full rounded-control bg-primary px-4 text-[14px] font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
          >
            {loading ? "Getting 3 quotes from Jupiter…" : "Check this swap"}
          </button>
          <p className="mt-3 text-center text-[12px] leading-4 text-ink-subtle">Read-only. Nothing is signed or sent; swap wherever you like afterwards.</p>
        </form>

        {error && (
          <div className="mx-auto mt-8 flex max-w-[760px] items-start gap-2 rounded-lg bg-danger-fill px-4 py-3 text-[14px] text-on-danger" role="alert">
            <span aria-hidden className="mt-px font-medium">!</span>
            <span>{error}</span>
          </div>
        )}

        {result && main && (
          <section className="mx-auto mt-16 grid max-w-[1000px] items-start gap-8 md:grid-cols-[minmax(0,360px)_1fr]" aria-live="polite">
            <div className="receipt-shadow mx-auto w-full max-w-[360px]">
              <div className="receipt-edge rounded-t-lg bg-paper px-6 pt-6 font-mono text-[13px] leading-5 text-paper-ink">
                <p className="text-center text-[11px] font-medium uppercase tracking-[0.3em]">Swap preview</p>
                <p className="mt-1 text-center text-[12px] text-ink-subtle">{new Date(result.quotedAt).toUTCString()}</p>
                <div className="my-4 border-t border-dashed border-paper-rule" />
                <Row k="You give" v={`${fmtAmount(main.amountIn)} ${result.input.symbol}`} />
                <Row k="Worth at market" v={usd(main.valueInUsd)} muted />
                <Row k="You get" v={`${fmtAmount(main.amountOut)} ${result.output.symbol}`} />
                <Row k="Worth at market" v={usd(main.valueOutUsd)} muted />
                <div className="my-4 border-t border-dashed border-paper-rule" />
                <div className="flex items-end justify-between">
                  <span className="text-[12px] font-medium uppercase tracking-[0.08em]">Hidden cost</span>
                  <span className={`num text-[32px] font-medium leading-9 tracking-[-0.025em] ${main.costUsd > 0.005 ? "text-on-danger" : "text-on-success"}`}>
                    {usd(main.costUsd)}
                  </span>
                </div>
                <p className="num mt-1 text-right text-[12px] text-ink-subtle">{pct(main.costPct)} of what you give</p>
                {main.worstCaseCostPct - main.costPct > 0.05 && (
                  <p className="num mt-1 text-right text-[12px] text-ink-subtle">Worst case with slippage: {pct(main.worstCaseCostPct)}</p>
                )}
                <div className="my-4 border-t border-dashed border-paper-rule" />
                <p className="text-center text-[11px] leading-4 text-ink-subtle">
                  Quote: Jupiter{main.router ? ` (${main.router})` : ""}
                  {main.route.length ? ` via ${main.route.join(" → ")}` : ""}
                  <br />
                  Market: CoinGecko · {result.input.priceSource} / {result.output.priceSource}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-lg border border-hairline p-4">
                <Badge tone={VERDICT[result.verdict].tone}>{VERDICT[result.verdict].label}</Badge>
                <p className="mt-2 text-[14px] text-ink">{VERDICT[result.verdict].line}</p>
              </div>

              <div className="rounded-lg border border-hairline">
                <h2 className="border-b border-hairline px-4 py-3 text-[13px] font-medium leading-4 text-ink-strong">How size changes the cost</h2>
                <ul>
                  {result.sizes.map((s) => (
                    <SizeRow key={s.multiplier} s={s} max={Math.max(...result.sizes.map((x) => Math.abs(x.costPct)), 0.05)} sym={result.input.symbol} />
                  ))}
                </ul>
              </div>

              {result.notes.length > 0 && (
                <ul className="space-y-2 rounded-lg bg-info-fill p-4 text-[14px] text-on-info">
                  {result.notes.map((n) => (
                    <li key={n} className="flex gap-2">
                      <span aria-hidden>→</span>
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
                  className="inline-flex h-8 items-center rounded-control bg-inverse px-3 text-[13px] font-medium text-on-inverse hover:bg-inverse-hover"
                >
                  Swap on Jupiter ↗
                </a>
                <Link
                  href="/"
                  className="inline-flex h-8 items-center rounded-control border border-hairline-strong bg-canvas px-3 text-[13px] font-medium text-ink-strong hover:bg-surface-2"
                >
                  See what your past swaps cost
                </Link>
              </div>
              <p className="text-[12px] leading-4 text-ink-subtle">
                <span className="font-mono">
                  {result.input.symbol}: {shortAddr(result.input.mint)} · {result.output.symbol}: {shortAddr(result.output.mint)}
                </span>
                . Quotes change by the second; this is a snapshot, not a promise.
              </p>
            </div>
          </section>
        )}
      </main>
      <SiteFooter extra="Quotes by Jupiter" />
    </>
  );
}

function Row({ k, v, muted }: { k: string; v: string; muted?: boolean }) {
  return (
    <div className={`num flex justify-between py-0.5 ${muted ? "pl-3 text-[12px] text-ink-subtle" : ""}`}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}

function SizeRow({ s, max, sym }: { s: CheckSize; max: number; sym: string }) {
  const label = s.multiplier === 1 ? "Your size" : s.multiplier < 1 ? "Half" : "Double";
  return (
    <li className="grid min-h-10 grid-cols-[minmax(0,6.5rem)_1fr_auto] sm:grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 border-b border-hairline px-4 py-2 text-[14px] last:border-0">
      <span className={s.multiplier === 1 ? "font-medium text-ink-strong" : "text-ink"}>
        {label}
        <span className="num ml-1.5 text-[12px] font-normal text-ink-subtle">
          {fmtAmount(s.amountIn)} {sym}
        </span>
      </span>
      <div className="h-1.5 rounded-full bg-surface-2" aria-hidden>
        <div className={`h-full rounded-full ${s.costPct > 0 ? "bg-danger" : "bg-success"}`} style={{ width: `${Math.max(2, (Math.abs(s.costPct) / max) * 100)}%` }} />
      </div>
      <span className="num text-right sm:w-28">
        <span className={s.costPct > 0 ? "text-on-danger" : "text-on-success"}>{pct(s.costPct)}</span>
        <span className="ml-1.5 text-[12px] text-ink-subtle">{usd(s.costUsd)}</span>
      </span>
    </li>
  );
}
