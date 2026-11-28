/**
 * ReeF's mark: water over a reef, with a coral sun. Drawn here so it is sharp
 * at any size and needs no image file. Used wherever a round badge stood in
 * with the letter R.
 */
export function ReefMark({ size = 40, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} role="img" aria-label="ReeF">
      <defs>
        <linearGradient id="reef-mark-sea" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0a84ff" />
          <stop offset="1" stopColor="#0a3fae" />
        </linearGradient>
        <clipPath id="reef-mark-round">
          <circle cx="20" cy="20" r="20" />
        </clipPath>
      </defs>
      <g clipPath="url(#reef-mark-round)">
        <rect width="40" height="40" fill="url(#reef-mark-sea)" />
        <circle cx="28.5" cy="11.5" r="4.2" fill="#ff8a5b" />
        {/* two swells: the near one light, the far one mint */}
        <path d="M-2 22c4.5-5 9-5 13.5 0s9 5 13.5 0 9-5 13.5 0 4 3 4 3V44H-2z" fill="#7cfcd8" opacity="0.55" />
        <path d="M-2 28c4.5-4.5 9-4.5 13.5 0s9 4.500 13.5 0 9-4.5 13.5 0 4 3 4 3V44H-2z" fill="#ffffff" />
      </g>
    </svg>
  );
}
