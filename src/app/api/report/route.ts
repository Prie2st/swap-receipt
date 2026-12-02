// GET /api/report?wallet=<address>&days=7|30|90
// Streams progress as newline-delimited JSON, then the finished report.

import { buildReport } from "@/lib/engine";
import { CoinGeckoError } from "@/lib/coingecko";
import type { ProgressEvent, Report } from "@/lib/types";

export const maxDuration = 300;

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const ALLOWED_DAYS = new Set([7, 30, 90]);

// Finished reports are cached briefly so refreshes and shared links are instant.
const cache = new Map<string, { at: number; report: Report }>();
const CACHE_MS = 10 * 60 * 1000;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const wallet = (url.searchParams.get("wallet") ?? "").trim();
  const days = Number(url.searchParams.get("days") ?? 30);

  if (!BASE58.test(wallet)) return Response.json({ error: "That doesn't look like a Solana wallet address." }, { status: 400 });
  if (!ALLOWED_DAYS.has(days)) return Response.json({ error: "Period must be 7, 30 or 90 days." }, { status: 400 });

  const key = `${wallet}|${days}`;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: ProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          // client went away
        }
      };
      try {
        const hit = cache.get(key);
        const report = hit && Date.now() - hit.at < CACHE_MS ? hit.report : await buildReport(wallet, days, send);
        cache.set(key, { at: Date.now(), report });
        send({ type: "result", report });
      } catch (err) {
        const message =
          err instanceof CoinGeckoError && err.status === 404
            ? "No trading history found for this wallet."
            : err instanceof CoinGeckoError && err.status === 429
              ? "Too many requests right now. Please try again in a minute."
              : "Something went wrong while building the report. Please try again.";
        console.error("report failed", err);
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
