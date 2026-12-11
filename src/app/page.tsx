"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Wallet } from "@wallet-standard/base";
import type { ProgressEvent, Report } from "@/lib/types";
import { connectWallet, onWalletsChange, solanaWallets } from "@/lib/wallet";
import { ReportView } from "@/components/ReportView";
import { SiteFooter, SiteHeader } from "@/components/Chrome";

const PERIODS = [7, 30, 90] as const;
type Period = (typeof PERIODS)[number];

// Public wallets that make good examples: an everyday meme-coin trader, and a
// professional trading bot for contrast (bots pay almost nothing; people pay a lot more).
const EXAMPLES = [
  { label: "Meme-coin trader", address: "DuEVXPCXvxKb66UMzqgNom4hxxXgU38SSzvrHgTEFvVn" },
  { label: "Trading bot", address: "5wi3iu37tJv72n8Z8Xz8bnz9wvkSS16mM4SThKAh4wkn" },
];

type Progress = { stage: string; done?: number; total?: number };

export default function Home() {
  const [address, setAddress] = useState("");
  const [days, setDays] = useState<Period>(7);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (wallet: string, period: Period) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setReport(null);
    setError(null);
    setProgress({ stage: "Starting" });
    const url = new URL(window.location.href);
    url.searchParams.set("wallet", wallet);
    url.searchParams.set("days", String(period));
    window.history.replaceState(null, "", url);

    try {
      const res = await fetch(`/api/report?wallet=${encodeURIComponent(wallet)}&days=${period}`, { signal: ac.signal });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Could not build the report.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const e = JSON.parse(line) as ProgressEvent;
          if (e.type === "progress") setProgress({ stage: e.stage, done: e.done, total: e.total });
          else if (e.type === "result") setReport(e.report);
          else if (e.type === "error") throw new Error(e.message);
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      if (abortRef.current === ac) setProgress(null);
    }
  }, []);

  // Wallets announce themselves after page load; keep the list fresh.
  useEffect(() => {
    const id = setTimeout(() => setWallets(solanaWallets()), 0);
    const off = onWalletsChange(() => setWallets(solanaWallets()));
    return () => {
      clearTimeout(id);
      off();
    };
  }, []);

  // Shared links (?wallet=...&days=...) open straight into a report.
  useEffect(() => {
    const id = setTimeout(() => {
      const p = new URLSearchParams(window.location.search);
      const w = p.get("wallet");
      const d = Number(p.get("days"));
      const period = (PERIODS as readonly number[]).includes(d) ? (d as Period) : 7;
      if (w) {
        setAddress(w);
        setDays(period);
        run(w, period);
      }
    }, 0);
    return () => clearTimeout(id);
  }, [run]);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const a = address.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) {
      setError("That doesn't look like a Solana wallet address.");
      return;
    }
    run(a, days);
  };

  const pickWallet = async (w: Wallet) => {
    setPickerOpen(false);
    try {
      const a = await connectWallet(w);
      setAddress(a);
      run(a, days);
    } catch (err) {
      setError((err as Error).message || "Wallet connection was cancelled.");
    }
  };

  const loading = progress !== null;

  return (
    <>
      <SiteHeader active="receipt" />
      <main className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        {/* Hero (HA1, centred statement): one headline, one lede, one form. */}
        <section className="pt-16 pb-10 text-center sm:pt-24">
          <h1 className="mx-auto max-w-3xl text-[clamp(2.25rem,1.4rem+3vw,3.5rem)] font-medium leading-[1.05] tracking-[-0.035em] text-ink-strong text-balance">
            What did your Solana swaps really cost?
          </h1>
          <p className="mx-auto mt-5 max-w-[620px] text-[18px] leading-7 tracking-[-0.01em] text-ink-subtle text-pretty">
            Fees, price impact, slippage and sandwich attacks never show up as a line item. We compare every swap you made with the market
            price just before it, and add up the difference.
          </p>
        </section>

        <form onSubmit={submit} className="mx-auto max-w-[760px] rounded-xl bg-canvas p-4 shadow-md sm:p-5">
          <label htmlFor="wallet" className="mb-2 block text-[13px] font-medium leading-4 text-ink-strong">
            Solana wallet
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="wallet"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Paste any Solana wallet address"
              spellCheck={false}
              autoComplete="off"
              className="addr h-10 min-w-0 flex-1 rounded-md border border-control-border bg-canvas px-3 font-mono text-[13px] text-ink-strong outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-ink-subtle hover:border-ink-subtle focus-visible:border-primary"
            />
            <div className="relative">
              <button
                type="button"
                onClick={() => (wallets.length === 1 ? pickWallet(wallets[0]) : setPickerOpen((o) => !o))}
                aria-expanded={pickerOpen}
                className="h-10 w-full whitespace-nowrap rounded-control border border-hairline-strong bg-canvas px-4 text-[14px] font-medium text-ink-strong hover:bg-surface-2 sm:w-auto"
              >
                Connect wallet
              </button>
              {pickerOpen && (
                <div className="absolute right-0 z-[60] mt-2 w-64 rounded-lg bg-canvas p-1 shadow-md">
                  {wallets.length === 0 ? (
                    <p className="p-3 text-[13px] text-ink-subtle">
                      No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or paste an address instead.
                    </p>
                  ) : (
                    wallets.map((w) => (
                      <button
                        key={w.name}
                        type="button"
                        onClick={() => pickWallet(w)}
                        className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[14px] text-ink hover:bg-surface-2"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={w.icon} alt="" className="h-4 w-4 rounded-xs" />
                        {w.name}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="h-10 whitespace-nowrap rounded-control bg-primary px-4 text-[14px] font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
            >
              {loading ? "Checking…" : "Get my receipt"}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-control bg-surface-2 p-0.5" role="radiogroup" aria-label="Period">
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={days === p}
                  onClick={() => setDays(p)}
                  className={`h-7 rounded-md px-3 text-[13px] font-medium ${days === p ? "bg-canvas text-ink-strong shadow-ring" : "text-ink-subtle hover:text-ink-strong"}`}
                >
                  {p} days
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-subtle">
              Try an example:
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.address}
                  type="button"
                  onClick={() => {
                    setAddress(ex.address);
                    run(ex.address, days);
                  }}
                  className="h-7 rounded-full border border-hairline-strong px-3 text-[13px] text-ink hover:bg-surface-2"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-3 text-[12px] leading-4 text-ink-subtle">Read-only. Connecting only shares your public address: nothing is signed or sent.</p>
        </form>

        {loading && (
          <div className="mx-auto mt-10 max-w-md text-center" aria-live="polite">
            <p className="num text-[13px] text-ink">
              {progress.stage}
              {progress.total ? ` · ${progress.done ?? 0} of ${progress.total}` : progress.done ? ` · ${progress.done} found` : ""}
            </p>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
              {progress.total ? (
                <div className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${Math.max(4, ((progress.done ?? 0) / progress.total) * 100)}%` }} />
              ) : (
                <div className="indeterminate h-full w-1/3 rounded-full bg-primary" />
              )}
            </div>
            <p className="mt-3 text-[12px] leading-4 text-ink-subtle">Busy wallets can take a minute: we look up the market price at the moment of every swap.</p>
          </div>
        )}

        {error && !loading && (
          <div className="mx-auto mt-8 flex max-w-[760px] items-start gap-2 rounded-lg bg-danger-fill px-4 py-3 text-[14px] text-on-danger" role="alert">
            <span aria-hidden className="mt-px font-medium">!</span>
            <span>{error}</span>
          </div>
        )}

        {report && <ReportView report={report} />}
      </main>
      <SiteFooter />
    </>
  );
}
