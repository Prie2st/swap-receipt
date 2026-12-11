# Swap Receipt

**What did your Solana swaps really cost?**

Every swap has costs that never show up as a line item: pool fees, price impact, slippage, routing fees and sandwich attacks. Swap Receipt takes any Solana wallet, compares every swap it made with the market price just before that swap, and adds up the difference into one receipt.

Built for the [Long Tail hackathon](https://superteam.fun/earn/hackathon/long-tail) (Trading & Financial Markets track).

- **Live app:** https://swap-receipt-rho.vercel.app
- **Demo video:** _add link_

<!-- Add 2–4 screenshots or GIFs here: the receipt, the by-DEX breakdown, an expanded swap. -->

## What it shows

- **The receipt:** total swapped, total hidden cost in dollars and as a share of every dollar swapped, how many swaps landed worse or better than the market, and a yearly projection.
- **By DEX and by token:** where the money went, so you can see which venues and which tokens cost you most.
- **Your most expensive swaps**, plus every swap. Each one opens up to show the exact prices used, the pool each price came from, how old that price was, and a Solscan link to the transaction.
- **Before you swap** (`/check`): enter a swap you're about to make and see its hidden cost *in advance*. Swap Receipt gets a live quote from Jupiter and values both sides at the market price right now, measured the same way past swaps are. It also quotes half and double the size, so you can see when a trade is too big for the token's pools, and gives plain tips such as "swapping in two halves could save about $5.53".

**Try it:** the home page has two example wallets. An everyday meme-coin trader paid **$111.66 in hidden costs on $5,750 of swaps in one week (1.94%, about $5,800 a year)**, while a professional trading bot pays almost nothing. That gap is the point: the costs fall on ordinary people.

## How the numbers are calculated

1. **Swaps.** We fetch the wallet's DEX trades from CoinGecko. A routed swap (for example SOL → USDC → BONK) comes back as several legs that share one transaction, so we join the legs back into the single swap the user made: what went in, what came out.
2. **Market price just before the swap.** For each token we pick its **highest-volume pool** and take the close of the last **1-minute candle before the swap**, priced in the token it's paired with (often SOL). We then convert to dollars using that paired token's price at the same moment, found the same way.
   - We rank pools by volume, not liquidity, on purpose: during testing, the liquidity-ranked pool for SOL had inflated reserves and a price 2 hours out of date.
   - A pool's price only changes when someone trades in it, so a candle from a while ago is still that pool's price. Prices more than a day old are not used.
   - If the main pool didn't exist yet at the time of the swap (for example a token that later moved from pump.fun to PumpSwap), we use the pool the wallet actually traded in.
3. **Hidden cost** = market value of what you gave − market value of what you got. Positive means you got less than the market price; negative means you did better than it.
4. **Honesty rules.**
   - USDC and USDT are valued at exactly $1.
   - If no market price exists before the swap (typically a bot buying in the very first minute a token trades), the swap is marked "not priced" and left out of the totals rather than guessed.
   - Swaps with a cost beyond ±50% are shown but not counted, since they are more likely a pricing gap than a real cost.
   - Trades CoinGecko flags as anomalous are excluded.
5. **Limits.** Solana network and priority fees are not included. A single swap can land slightly better or worse than the previous minute's close because the market moved within the minute; across many swaps that noise averages out, while fees, price impact and slippage do not.

## How CoinGecko API is used

All market data comes from the CoinGecko API (onchain endpoints, network `solana`):

| What | Endpoint |
|---|---|
| Every swap a wallet made | `GET /onchain/networks/solana/wallets/{address}/trades` (Analyst plan) |
| Token names, symbols, logos | `GET /onchain/networks/solana/tokens/multi/{addresses}` |
| Choosing each token's reference pool | `GET /onchain/networks/solana/tokens/{address}/pools` |
| Market price just before each swap | `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?currency=token` |
| Before you swap: token decimals and a fallback price | `GET /onchain/networks/solana/tokens/multi/{addresses}` |

The "Before you swap" check also asks [Jupiter's Swap API](https://developers.jup.ag) for quotes (read-only; nothing is signed). The market side of every comparison is always CoinGecko.

**Reliability:** every CoinGecko and Jupiter request has a timeout and retries dropped connections, so one slow request can't stall a report. Prices for related tokens are resolved without waiting on each other, which avoids a deadlock we found when two tokens were each priced through the other's pool.

The API key stays on the server (`src/lib/coingecko.ts`). Requests are rate-limited, retried on errors and cached in memory. "Data by CoinGecko API" is shown on every page.

## How Solana is used

- **Solana onchain data** is the whole product: every swap analysed is a Solana DEX trade (Raydium, Orca, Meteora, PumpSwap and others), priced from Solana pools.
- **Before-you-swap quotes** come from Jupiter, Solana's main swap router, for the exact route you'd get, with a one-click link to make the swap there.
- **Connect a Solana wallet** (Phantom, Solflare, Backpack or any Wallet Standard wallet) to load your own receipt. It only reads your public address: nothing is signed or sent. You can also paste any address.
- Every swap links to its transaction on Solscan, and every price links to the Solana pool it came from.

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer and a CoinGecko API key with Analyst access or above.

```bash
git clone <this repo>
cd hidden-cost
npm install
cp .env.example .env.local   # then paste your key into .env.local (JUPITER_API_KEY is optional)
npm run dev
```

Open http://localhost:3000 and paste a wallet address.

## Project layout

```
src/lib/coingecko.ts      CoinGecko client: rate limit, retries, caching, endpoint helpers
src/lib/engine.ts         The hidden-cost calculation
src/app/api/report/       API route that streams progress, then the finished report
src/app/page.tsx          Wallet input, connect button, progress
src/components/ReportView.tsx   The receipt, breakdowns and swap list
src/lib/check.ts          Before you swap: quote vs market at 0.5×, 1× and 2× the size, plus tips
src/lib/jupiter.ts        Jupiter Swap API v2 quotes (read-only)
src/app/check/page.tsx    The "Before you swap" screen
src/app/api/check/        API route for the check
```

## Built during the hackathon

Everything in this repository was built from 1 December 2026 onwards.
