"use client";

import { useMemo, useState } from "react";
import type { Breakdown, Report, Side, Swap } from "@/lib/types";
import { amount, dexLabel, pct, shortAddr, timeAgo, usd } from "@/lib/format";

const solscanTx = (h: string) => `https://solscan.io/tx/${h}`;
const geckoPool = (a: string) => `https://www.geckoterminal.com/solana/pools/${a}`;

export function ReportView({ report }: { report: Report }) {
  const t = report.totals;
  const days = Math.round((Date.parse(report.toIso) - Date.parse(report.fromIso)) / 86400000);
  const sym = (addr: string) => report.tokens[addr]?.symbol ?? shortAddr(addr);

  const worst = useMemo(
    () =>
      report.swaps
        .filter((s) => s.status === "ok" && s.costUsd! > 0)
        .sort((a, b) => b.costUsd! - a.costUsd!)
        .slice(0, 5),
    [report],
  );

  if (t.swaps === 0) {
    return (
      <section className="mx-auto mt-12 max-w-xl rounded-2xl border border-line bg-panel p-8 text-center">
        <h2 className="text-xl font-semibold">No swaps in the last {days} days</h2>
        <p className="mt-2 text-muted">Try a longer period, or another wallet.</p>
      </section>
    );
  }

  const yearly = days > 0 ? (t.costUsd / days) * 365 : 0;
  const shareText = `My Solana swaps cost me ${usd(t.costUsd)} in hidden fees and slippage over ${days} days (${pct(t.costPct)} of ${usd(t.volumeUsd, 0)} swapped). Check yours:`;

  return (
    <div className="mt-12 space-y-10">
      {/* Receipt */}
      <section className="grid items-start gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="receipt-edge rounded-t-xl bg-paper px-6 pt-6 font-mono text-paper-ink shadow-2xl shadow-black/50">
          <div className="text-center">
            <p className="text-xs tracking-[0.3em]">SWAP RECEIPT</p>
            <p className="mt-1 text-xs opacity-70">
              {shortAddr(report.wallet)} · last {days} days
            </p>
          </div>
          <div className="my-4 border-t border-dashed border-paper-ink/40" />
          <Row label="Swaps" value={String(t.swaps)} />
          <Row label="Total swapped" value={usd(t.volumeUsd, 0)} />
          <Row label="Worse than market" value={`${t.worseThanMarket} swaps`} />
          <Row label="Better than market" value={`${t.betterThanMarket} swaps`} />
          {t.unpriced + t.outliers > 0 && <Row label="Couldn't price" value={`${t.unpriced + t.outliers} swaps`} muted />}
          <div className="my-4 border-t border-dashed border-paper-ink/40" />
          <div className="flex items-end justify-between gap-4">
            <span className="text-sm font-semibold">HIDDEN COST</span>
            <span className={`num text-3xl font-bold ${t.costUsd > 0 ? "text-[#c2321f]" : "text-[#13804f]"}`}>{usd(t.costUsd)}</span>
          </div>
          <p className="num mt-1 text-right text-xs opacity-70">{pct(t.costPct)} of every dollar swapped</p>
          {days > 0 && t.costUsd > 0 && (
            <p className="num mt-3 text-center text-xs opacity-70">At this pace: about {usd(yearly, 0)} a year</p>
          )}
          <div className="my-4 border-t border-dashed border-paper-ink/40" />
          <p className="text-center text-[10px] leading-relaxed opacity-60">
            Prices: CoinGecko API, 1-min candles
            <br />
            {new Date(report.generatedAt).toUTCString()}
          </p>
        </div>

        <div className="space-y-6">
          <Breakdowns title="By DEX" rows={report.byDex.map((b) => ({ ...b, label: dexLabel(b.key) }))} />
          <Breakdowns title="By token" rows={report.byToken.slice(0, 8)} />
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(typeof window !== "undefined" ? window.location.href : "")}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-white/5"
            >
              Share on X
            </a>
            <CopyLink />
          </div>
        </div>
      </section>

      {report.truncated && (
        <p className="rounded-lg border border-line bg-panel px-4 py-3 text-sm text-muted">
          This wallet trades a lot, so the receipt covers its {t.swaps} most recent swaps, back to{" "}
          {new Date(report.swaps[report.swaps.length - 1].time).toUTCString().slice(0, 22)} UTC.
        </p>
      )}

      {worst.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Your most expensive swaps</h2>
          <p className="mt-1 text-sm text-muted">Where the gap between what you paid and the market price was biggest.</p>
          <div className="mt-4 space-y-2">
            {worst.map((s) => (
              <SwapRow key={s.txHash} s={s} sym={sym} highlight />
            ))}
          </div>
        </section>
      )}

      <AllSwaps report={report} sym={sym} />

      <section id="method" className="rounded-2xl border border-line bg-panel p-6">
        <h2 className="text-lg font-semibold">How we calculate it</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted">
          {report.method.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted">
          A single swap can land slightly better or worse than the previous minute&apos;s close just because the market moved within that
          minute. Over many swaps, that noise averages out; the fees, price impact and slippage do not.
        </p>
      </section>
    </div>
  );
}

function ageText(sec: number) {
  if (sec < 120) return `${sec}s`;
  if (sec < 7200) return `${Math.round(sec / 60)} min`;
  return `${Math.round(sec / 3600)} h`;
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`num flex justify-between py-0.5 text-sm ${muted ? "opacity-60" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function Breakdowns({ title, rows }: { title: string; rows: Breakdown[] }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.costUsd)), 0.0001);
  return (
    <div className="rounded-2xl border border-line bg-panel p-5">
      <h3 className="text-sm font-semibold text-muted">{title}</h3>
      <div className="mt-3 space-y-2.5">
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate" title={r.label}>
              {r.label}
              <span className="ml-1 text-xs text-muted">×{r.swaps}</span>
            </span>
            <div className="h-2 rounded-full bg-ink">
              <div
                className={`h-full rounded-full ${r.costUsd >= 0 ? "bg-loss" : "bg-gain"}`}
                style={{ width: `${Math.max(2, (Math.abs(r.costUsd) / max) * 100)}%` }}
              />
            </div>
            <span className="num w-32 text-right">
              <span className={r.costUsd >= 0 ? "text-loss" : "text-gain"}>{usd(r.costUsd)}</span>
              <span className="ml-1.5 text-xs text-muted">{pct(r.costPct)}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SideText({ sides, sym }: { sides: Side[]; sym: (a: string) => string }) {
  return (
    <>
      {sides.map((x, i) => (
        <span key={x.token}>
          {i > 0 && " + "}
          <span className="num">{amount(x.amount)}</span> {sym(x.token)}
        </span>
      ))}
    </>
  );
}

function SwapRow({ s, sym, highlight }: { s: Swap; sym: (a: string) => string; highlight?: boolean }) {
  const [open, setOpen] = useState(false);
  const cost = s.costUsd;
  return (
    <div className={`rounded-xl border ${highlight ? "border-loss/30" : "border-line"} bg-panel`}>
      <button onClick={() => setOpen((o) => !o)} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-left text-sm sm:grid-cols-[6rem_1fr_9rem_auto]">
        <span className="hidden text-muted sm:block">{timeAgo(s.time)}</span>
        <span className="min-w-0 truncate">
          <SideText sides={s.ins} sym={sym} /> <span className="text-muted">→</span> <SideText sides={s.outs} sym={sym} />
        </span>
        <span className="hidden truncate text-xs text-muted sm:block">{s.dexes.map(dexLabel).join(" + ")}</span>
        <span className="num text-right">
          {s.status === "ok" || s.status === "outlier" ? (
            <>
              <span className={cost! >= 0 ? "text-loss" : "text-gain"}>{usd(cost!)}</span>
              <span className="ml-1.5 text-xs text-muted">{pct(s.costPct!)}</span>
            </>
          ) : (
            <span className="text-xs text-muted">not priced</span>
          )}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-line px-4 py-3 text-xs text-muted">
          {s.note && <p className="text-white/80">{s.note}</p>}
          <table className="num w-full">
            <tbody>
              {[...s.ins.map((x) => ["Gave", x] as const), ...s.outs.map((x) => ["Got", x] as const)].map(([k, x]) => {
                const pool = x.pool;
                return (
                  <tr key={k + x.token}>
                    <td className="py-0.5 pr-3">{k}</td>
                    <td className="pr-3 text-white/90">
                      {amount(x.amount)} {sym(x.token)}
                    </td>
                    <td className="pr-3">{x.priceUsd !== null ? `@ ${usd(x.priceUsd, x.priceUsd < 1 ? 6 : 4)}` : "no price"}</td>
                    <td className="pr-3">{x.valueUsd !== null ? `= ${usd(x.valueUsd)}` : ""}</td>
                    <td>
                      {pool ? (
                        <a href={geckoPool(pool.address)} target="_blank" rel="noreferrer" className="underline decoration-dotted hover:text-white">
                          {pool.name}
                        </a>
                      ) : x.priceUsd === 1 ? (
                        "stablecoin, $1"
                      ) : (
                        ""
                      )}
                      {x.priceAgeSec !== null && x.priceAgeSec > 0 ? ` · ${ageText(x.priceAgeSec)} before` : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            {new Date(s.time).toUTCString()} · {s.hops} pool{s.hops > 1 ? "s" : ""} ·{" "}
            <a href={solscanTx(s.txHash)} target="_blank" rel="noreferrer" className="underline decoration-dotted hover:text-white">
              View on Solscan
            </a>
          </p>
        </div>
      )}
    </div>
  );
}

function AllSwaps({ report, sym }: { report: Report; sym: (a: string) => string }) {
  const [shown, setShown] = useState(20);
  return (
    <section>
      <h2 className="text-lg font-semibold">All swaps</h2>
      <p className="mt-1 text-sm text-muted">Newest first. Tap a swap to see the prices we used.</p>
      <div className="mt-4 space-y-2">
        {report.swaps.slice(0, shown).map((s) => (
          <SwapRow key={s.txHash} s={s} sym={sym} />
        ))}
      </div>
      {shown < report.swaps.length && (
        <button onClick={() => setShown((n) => n + 50)} className="mt-4 w-full rounded-xl border border-line py-3 text-sm text-muted hover:text-white">
          Show more ({report.swaps.length - shown} left)
        </button>
      )}
    </section>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="rounded-lg border border-line px-3 py-2 text-sm hover:bg-white/5"
    >
      {copied ? "Link copied" : "Copy link"}
    </button>
  );
}
