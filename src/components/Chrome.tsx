import Link from "next/link";

/** Top navigation shared by both pages (71UI marketing nav: 56px, subtle links, one outlined action). */
export function SiteHeader({ active }: { active: "receipt" | "check" }) {
  const link = (on: boolean) =>
    `whitespace-nowrap rounded-md px-2 py-1.5 text-[13px] leading-5 sm:px-2.5 sm:text-[14px] ${on ? "bg-surface-2 text-ink-strong" : "text-ink-subtle hover:text-ink-strong"}`;
  return (
    <header className="border-b border-hairline">
      <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-medium tracking-[-0.01em] text-ink-strong">
          <ReceiptMark />
          Swap Receipt
        </Link>
        <nav className="flex items-center gap-0.5 sm:gap-1" aria-label="Main">
          <Link href="/" className={link(active === "receipt")} aria-current={active === "receipt" ? "page" : undefined}>
            My receipt
          </Link>
          <Link href="/check" className={link(active === "check")} aria-current={active === "check" ? "page" : undefined}>
            Before you swap
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter({ extra }: { extra?: string }) {
  return (
    <footer className="mt-24 border-t border-hairline">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-4 py-8 text-[12px] leading-4 text-ink-subtle sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className="text-ink hover:text-ink-strong hover:underline">
            Data by CoinGecko API
          </a>
          {extra ? ` · ${extra}` : ""}
        </p>
        <p>Built for the Long Tail hackathon on Solana. Not financial advice.</p>
      </div>
    </footer>
  );
}

/** 20px brand mark: a tiny receipt with a torn edge. */
function ReceiptMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden className="text-ink-strong">
      <path d="M4 2.5h12v15l-2-1.25-2 1.25-2-1.25-2 1.25-2-1.25-2 1.25z" fill="currentColor" />
      <path d="M7 7h6M7 10h6M7 13h3.5" stroke="#fff" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

/** 71UI status badge: 20px tall, 6px radius, tinted fill + same-hue text. */
export function Badge({ tone, children }: { tone: "success" | "warning" | "danger" | "info" | "neutral"; children: React.ReactNode }) {
  const cls = {
    success: "bg-success-fill text-on-success",
    warning: "bg-warning-fill text-on-warning",
    danger: "bg-danger-fill text-on-danger",
    info: "bg-info-fill text-on-info",
    neutral: "bg-surface-2 text-ink",
  }[tone];
  return <span className={`inline-flex h-5 items-center whitespace-nowrap rounded-sm px-2 text-[12px] font-medium leading-4 ${cls}`}>{children}</span>;
}
