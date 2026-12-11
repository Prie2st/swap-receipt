"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Wallet } from "@wallet-standard/base";
import type { ProgressEvent, Report } from "@/lib/types";
import { connectWallet, onWalletsChange, solanaWallets } from "@/lib/wallet";
import Link from "next/link";
import { ReportView } from "@/components/ReportView";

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
    <main className="mx-auto w-full max-w-5xl px-5 pb-20">
      <header className="flex items-center justify-between py-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-paper font-mono text-sm text-paper-ink">≡</span>
          Swap Receipt
        </Link>
        <nav className="flex items-center gap-5 text-sm text-muted">
          <Link href="/check" className="rounded-lg border border-line px-3 py-1.5 text-white hover:bg-white/5">
            Before you swap
          </Link>
          <a href="#method" className="hidden hover:text-white sm:inline">
            How it works
          </a>
        </nav>
      </header>

      <section className="pt-10 pb-8 text-center">
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          What did your Solana swaps <span className="text-loss">really</span> cost?
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted text-pretty">
          Fees, price impact, slippage and sandwich attacks never show up as a line item. We compare every swap you made with the
          market price just before it, and add up the difference.
        </p>
      </section>

      <form onSubmit={submit} className="mx-auto max-w-3xl rounded-2xl border border-line bg-panel p-3 shadow-2xl shadow-black/40">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste any Solana wallet address"
            spellCheck={false}
            autoComplete="off"
            aria-label="Solana wallet address"
            className="min-w-0 flex-1 rounded-xl bg-ink px-4 py-3 font-mono text-sm outline-none ring-accent/60 placeholder:font-sans placeholder:text-muted focus:ring-2"
          />
          <div className="relative">
            <button
              type="button"
              onClick={() => (wallets.length === 1 ? pickWallet(wallets[0]) : setPickerOpen((o) => !o))}
              className="w-full rounded-xl border border-line px-4 py-3 text-sm font-medium hover:bg-white/5 sm:w-auto"
            >
              Connect wallet
            </button>
            {pickerOpen && (
              <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-line bg-panel p-2 shadow-xl">
                {wallets.length === 0 ? (
                  <p className="p-3 text-sm text-muted">
                    No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or paste an address instead.
                  </p>
                ) : (
                  wallets.map((w) => (
                    <button
                      key={w.name}
                      type="button"
                      onClick={() => pickWallet(w)}
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/5"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={w.icon} alt="" className="h-6 w-6 rounded" />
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
            className="rounded-xl bg-paper px-5 py-3 text-sm font-semibold text-paper-ink hover:bg-white disabled:opacity-60"
          >
            {loading ? "Checking…" : "Get my receipt"}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 text-sm">
          <div className="flex items-center gap-1 rounded-lg bg-ink p-1" role="radiogroup" aria-label="Period">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={days === p}
                onClick={() => setDays(p)}
                className={`rounded-md px-3 py-1 ${days === p ? "bg-panel text-white" : "text-muted hover:text-white"}`}
              >
                {p} days
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-muted">
            Try:
            {EXAMPLES.map((ex) => (
              <button
                key={ex.address}
                type="button"
                onClick={() => {
                  setAddress(ex.address);
                  run(ex.address, days);
                }}
                className="rounded-md border border-line px-2 py-1 text-xs hover:text-white"
              >
                {ex.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 px-1 text-xs text-muted">Read-only. Connecting only shares your public address: nothing is signed or sent.</p>
      </form>

      {loading && (
        <div className="mx-auto mt-10 max-w-md text-center" aria-live="polite">
          <p className="text-sm text-muted">
            {progress.stage}
            {progress.total ? ` · ${progress.done ?? 0} of ${progress.total}` : progress.done ? ` · ${progress.done} found` : ""}
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
            {progress.total ? (
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.max(4, ((progress.done ?? 0) / progress.total) * 100)}%` }} />
            ) : (
              <div className="indeterminate h-full w-1/3 rounded-full bg-accent" />
            )}
          </div>
          <p className="mt-3 text-xs text-muted">Busy wallets can take a minute: we look up the market price at the moment of every swap.</p>
        </div>
      )}

      {error && !loading && (
        <div className="mx-auto mt-8 max-w-3xl rounded-xl border border-loss/40 bg-loss/10 px-4 py-3 text-sm text-loss" role="alert">
          {error}
        </div>
      )}

      {report && <ReportView report={report} />}

      <footer className="mt-24 flex flex-col items-center gap-2 border-t border-line pt-8 text-center text-xs text-muted">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="hover:text-white">
          Data by CoinGecko API
        </a>
        <p>Built for the Long Tail hackathon on Solana. Not financial advice.</p>
      </footer>
    </main>
  );
}
