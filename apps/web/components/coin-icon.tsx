/* eslint-disable @next/next/no-img-element */

/** The Sui droplet, inside a white circle with room around it (the file is the bare mark, edge to edge). */
function SuiMark({ className }: { className: string }) {
  return (
    <span className={`grid place-items-center rounded-full bg-white ${className}`}>
      <img src="/sui.png" alt="" className="h-[62%] w-[62%] object-contain" />
    </span>
  );
}

/**
 * A coin's picture. USDC is its own logo; SUI is the droplet on white; Sui
 * Dollar (USDSUI) is a dollar on Sui, so it is the dollar logo with a small Sui
 * badge at its base.
 */
export function CoinIcon({ symbol, size = 44 }: { symbol: string; size?: number }) {
  const box = { width: size, height: size };
  if (symbol === "SUI") {
    return (
      <span className="block shrink-0 rounded-full border border-[color:var(--glass-border)]" style={box}>
        <SuiMark className="h-full w-full" />
      </span>
    );
  }
  if (symbol === "USDC" || symbol === "USDSUI") {
    return (
      <span className="relative block shrink-0" style={box}>
        <img src="/usdc.png" alt="" className="h-full w-full rounded-full object-cover" />
        {symbol === "USDSUI" ? (
          <span className="absolute -bottom-0.5 -right-0.5 block h-[46%] w-[46%] rounded-full ring-2 ring-[color:var(--surface)]">
            <SuiMark className="h-full w-full" />
          </span>
        ) : null}
      </span>
    );
  }
  return (
    <span className="grid shrink-0 place-items-center rounded-full border border-[color:var(--glass-border)] bg-surface-muted text-[13px] font-black text-ink" style={box}>
      $
    </span>
  );
}
