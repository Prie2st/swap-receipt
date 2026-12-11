// GET /api/check?in=<mint>&out=<mint>&amount=<in token units> → hidden cost of that swap before you make it.
import { checkSwap, CheckError } from "@/lib/check";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const inMint = p.get("in") ?? "";
  const outMint = p.get("out") ?? "";
  const amount = Number(p.get("amount"));
  if (!BASE58.test(inMint) || !BASE58.test(outMint)) return Response.json({ error: "Pick two tokens." }, { status: 400 });
  if (!(amount > 0) || amount > 1e15) return Response.json({ error: "Enter an amount." }, { status: 400 });
  try {
    return Response.json(await checkSwap(inMint, outMint, amount));
  } catch (err) {
    if (err instanceof CheckError) return Response.json({ error: err.message }, { status: 422 });
    console.error("check failed", err);
    return Response.json({ error: "Something went wrong while checking this swap. Please try again." }, { status: 500 });
  }
}
