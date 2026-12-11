"use client";

import { useMemo, useState } from "react";
import type { Breakdown, Report, Side, Swap } from "@/lib/types";
import { amount, dexLabel, pct, shortAddr, timeAgo, usd } from "@/lib/format";
import { Badge } from "@/components/Chrome";

const solscanTx = (h: string) => `https://solscan.io/tx/${h}`;
const geckoPool = (a: string) => `https://www.geckoterminal.com/solana/pools/${a}`;

/** Text colour for a cost: red when you paid more than market, green when you beat it. Always shown with its sign. */
const costTone = (v: number) => (v > 0 ? "text-on-danger" : v < 0 ? "text-on-success" : "text-ink-subtle");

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
      <section className="mx-auto mt-12 max-w-md rounded-lg border border-hairline px-6 py-10 text-center">
        <ReceiptGlyph />
        <h2 className="mt-4 text-[16px] font-medium leading-5 tracking-[-0.01em] text-ink-strong">No swaps in the last {days} days</h2>
        <p className="mt-1.5 text-[14px] text-ink-subtle">Choose a longer period above, or try another wallet.</p>
      </section>
    );
  }

  const yearly = days > 0 ? (t.costUsd / days) * 365 : 0;
  const shareText = `My Solana swaps cost me ${usd(t.costUsd)} in hidden fees and slippage over ${days} days (${pct(t.costPct)} of ${usd(t.volumeUsd, 0)} swapped). Check yours:`;

  return (
    <div className="mt-16 space-y-16">
      <section className="grid items-start gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
        {/* The receipt: the page's one loud idea. Everything around it stays quiet. */}
        <div className="receipt-shadow mx-auto w-full max-w-[380px]">
          <div className="receipt-edge rounded-t-lg bg-paper px-6 pt-6 font-mono text-[13px] leading-5 text-paper-ink">
            <div className="text-center">
              <p className="text-[11px] font-medium uppercase tracking-[0.3em]">Swap receipt</p>
              <p className="mt-1 text-[12px] text-ink-subtle">
                {shortAddr(report.wallet)} · last {days} days
              </p>
            </div>
            <Rule />
            <Row label="Swaps" value={String(t.swaps)} />
            <Row label="Total swapped" value={usd(t.volumeUsd, 0)} />
            <Row label="Worse than market" value={`${t.worseThanMarket} swaps`} />
            <Row label="Better than market" value={`${t.betterThanMarket} swaps`} />
            {t.unpriced + t.outliers > 0 && <Row label="Couldn't price" value={`${t.unpriced + t.outliers} swaps`} muted />}
            <Rule />
            <div className="flex items-end justify-between gap-4">
              <span className="text-[12px] font-medium uppercase tracking-[0.08em]">Hidden cost</span>
              <span className={`num text-[32px] font-medium leading-9 tracking-[-0.025em] ${costTone(t.costUsd)}`}>{usd(t.costUsd)}</span>
            </div>
            <p className="num mt-1 text-right text-[12px] text-ink-subtle">{pct(t.costPct)} of every dollar swapped</p>
            {days > 0 && t.costUsd > 0 && <p className="num mt-3 text-center text-[12px] text-ink-subtle">At this pace: about {usd(yearly, 0)} a year</p>}
            <Rule />
            <p className="text-center text-[11px] leading-4 text-ink-subtle">
              Prices: CoinGecko API, 1-min candles
              <br />
              {new Date(report.generatedAt).toUTCString()}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <Breakdowns title="Where it went, by DEX" rows={report.byDex.map((b) => ({ ...b, label: dexLabel(b.key) }))} />
          <Breakdowns title="By token" rows={report.byToken.slice(0, 8)} />
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(typeof window !== "undefined" ? window.location.href : "")}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center rounded-control border border-hairline-strong bg-canvas px-3 text-[13px] font-medium text-ink-strong hover:bg-surface-2"
            >
              Share on X
            </a>
            <CopyLink />
          </div>
        </div>
      </section>

      {report.truncated && (
        <p className="rounded-lg bg-info-fill px-4 py-3 text-[14px] text-on-info">
          This wallet trades a lot, so the receipt covers its {t.swaps} most recent swaps, back to{" "}
          {new Date(report.swaps[report.swaps.length - 1].time).toUTCString().slice(0, 22)} UTC.
        </p>
      )}

      {worst.length > 0 && (
        <section>
          <SectionHead title="Your most expensive swaps" sub="Where the gap between what you paid and the market price was biggest." />
          <SwapTable swaps={worst} sym={sym} />
        </section>
      )}

      <AllSwaps report={report} sym={sym} />

      <section id="method" className="scroll-mt-6 border-t border-hairline pt-10">
        <div className="grid gap-6 md:grid-cols-[5fr_7fr]">
          <h2 className="text-[24px] font-medium leading-[30px] tracking-[-0.02em] text-ink-strong text-balance">
            How we calculate it <span className="text-ink-subtle">and what it leaves out.</span>
          </h2>
          <div>
            <ol className="list-decimal space-y-2 pl-5 text-[14px] leading-5 text-ink marker:text-ink-subtle">
              {report.method.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ol>
            <p className="mt-4 text-[14px] leading-5 text-ink-subtle">
              A single swap can land slightly better or worse than the previous minute&apos;s close just because the market moved within that
              minute. Over many swaps, that noise averages out; the fees, price impact and slippage do not.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function SectionHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-[20px] font-medium leading-[26px] tracking-[-0.015em] text-ink-strong">{title}</h2>
      <p className="mt-1 text-[14px] text-ink-subtle">{sub}</p>
    </div>
  );
}

function Rule() {
  return <div className="my-4 border-t border-dashed border-paper-rule" />;
}

function ReceiptGlyph() {
  return (
    <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-surface-2 text-ink-subtle" aria-hidden>
      <svg width="20" height="20" viewBox="0 0 20 20">
        <path d="M4 2.5h12v15l-2-1.25-2 1.25-2-1.25-2 1.25-2-1.25-2 1.25z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function ageText(sec: number) {
  if (sec < 120) return `${sec}s`;
  if (sec < 7200) return `${Math.round(sec / 60)} min`;
  return `${Math.round(sec / 3600)} h`;
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`num flex justify-between py-0.5 ${muted ? "text-ink-subtle" : ""}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function Breakdowns({ title, rows }: { title: string; rows: Breakdown[] }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.costUsd)), 0.0001);
  return (
    <div className="rounded-lg border border-hairline bg-canvas">
      <h3 className="border-b border-hairline px-4 py-3 text-[13px] font-medium leading-4 text-ink-strong">{title}</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.key} className="grid min-h-10 grid-cols-[minmax(0,6.5rem)_1fr_auto] sm:grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3 border-b border-hairline px-4 py-2 text-[14px] last:border-0">
            <span className="truncate text-ink" title={r.label}>
              {r.label}
              <span className="num ml-1 text-[12px] text-ink-subtle">×{r.swaps}</span>
            </span>
            <div className="h-1.5 rounded-full bg-surface-2" aria-hidden>
              <div
                className={`h-full rounded-full ${r.costUsd >= 0 ? "bg-danger" : "bg-success"}`}
                style={{ width: `${Math.max(2, (Math.abs(r.costUsd) / max) * 100)}%` }}
              />
            </div>
            <span className="num text-right sm:w-32">
              <span className={costTone(r.costUsd)}>{usd(r.costUsd)}</span>
              <span className="ml-1.5 text-[12px] text-ink-subtle">{pct(r.costPct)}</span>
            </span>
          </li>
        ))}
      </ul>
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

/** Hairline table of swaps: 44px rows, header in subtle 12px, numbers right-aligned. */
function SwapTable({ swaps, sym }: { swaps: Swap[]; sym: (a: string) => string }) {
  return (
    <div className="overflow-hidden rounded-lg border border-hairline">
      <div className="hidden grid-cols-[6rem_1fr_10rem_9rem_1.5rem] gap-3 border-b border-hairline bg-surface px-4 py-2 text-[12px] font-medium leading-4 text-ink-subtle sm:grid">
        <span>When</span>
        <span>Swap</span>
        <span>Venue</span>
        <span className="text-right">Hidden cost</span>
        <span />
      </div>
      {swaps.map((s) => (
        <SwapRow key={s.txHash} s={s} sym={sym} />
      ))}
    </div>
  );
}

function SwapRow({ s, sym }: { s: Swap; sym: (a: string) => string }) {
  const [open, setOpen] = useState(false);
  const cost = s.costUsd;
  return (
    <div className="border-b border-hairline last:border-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="grid min-h-11 w-full grid-cols-[1fr_auto_1.5rem] items-center gap-3 px-4 py-2.5 text-left text-[14px] hover:bg-surface sm:grid-cols-[6rem_1fr_10rem_9rem_1.5rem]"
      >
        <span className="hidden text-ink-subtle sm:block">{timeAgo(s.time)}</span>
        <span className="min-w-0 truncate text-ink-strong">
          <SideText sides={s.ins} sym={sym} /> <span className="text-ink-subtle">→</span> <SideText sides={s.outs} sym={sym} />
        </span>
        <span className="hidden truncate text-[13px] text-ink-subtle sm:block">{s.dexes.map(dexLabel).join(" + ")}</span>
        <span className="num text-right">
          {s.status === "ok" || s.status === "outlier" ? (
            <>
              <span className={costTone(cost!)}>{usd(cost!)}</span>
              <span className="ml-1.5 text-[12px] text-ink-subtle">{pct(s.costPct!)}</span>
            </>
          ) : (
            <Badge tone="neutral">Not priced</Badge>
          )}
        </span>
        <span className={`text-ink-subtle transition-transform duration-150 ease-out ${open ? "rotate-90" : ""}`} aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-hairline bg-surface px-4 py-3 text-[13px] text-ink-subtle">
          {s.status === "outlier" && <Badge tone="warning">Not counted in totals</Badge>}
          {s.note && <p className="text-ink">{s.note}</p>}
          <div className="overflow-x-auto">
            <table className="num w-full min-w-[520px]">
              <tbody>
                {[...s.ins.map((x) => ["Gave", x] as const), ...s.outs.map((x) => ["Got", x] as const)].map(([k, x]) => {
                  const pool = x.pool;
                  return (
                    <tr key={k + x.token} className="h-8">
                      <td className="pr-3 text-ink-subtle">{k}</td>
                      <td className="pr-3 text-ink-strong">
                        {amount(x.amount)} {sym(x.token)}
                      </td>
                      <td className="pr-3 text-right">{x.priceUsd !== null ? `@ ${usd(x.priceUsd, x.priceUsd < 1 ? 6 : 4)}` : "no price"}</td>
                      <td className="pr-3 text-right text-ink">{x.valueUsd !== null ? `= ${usd(x.valueUsd)}` : ""}</td>
                      <td>
                        {pool ? (
                          <a href={geckoPool(pool.address)} target="_blank" rel="noreferrer" className="text-primary-hover hover:underline">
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
          </div>
          <p>
            {new Date(s.time).toUTCString()} · {s.hops} pool{s.hops > 1 ? "s" : ""} ·{" "}
            <a href={solscanTx(s.txHash)} target="_blank" rel="noreferrer" className="text-primary-hover hover:underline">
              View on Solscan ↗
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
      <SectionHead title="All swaps" sub="Newest first. Open a swap to see the prices we used and where they came from." />
      <SwapTable swaps={report.swaps.slice(0, shown)} sym={sym} />
      {shown < report.swaps.length && (
        <button
          onClick={() => setShown((n) => n + 50)}
          className="mt-3 h-10 w-full rounded-control border border-hairline-strong bg-canvas text-[14px] font-medium text-ink-strong hover:bg-surface-2"
        >
          Show {Math.min(50, report.swaps.length - shown)} more <span className="num text-ink-subtle">({report.swaps.length - shown} left)</span>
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
      className="inline-flex h-8 items-center rounded-control border border-hairline-strong bg-canvas px-3 text-[13px] font-medium text-ink-strong hover:bg-surface-2"
    >
      {copied ? "Link copied" : "Copy link"}
    </button>
  );
}
