import { TONE } from "@/lib/tones";
import { DROP } from "./reef-mark";

const COLOURS = [TONE.home, TONE.receive, TONE.cashout, TONE.add, TONE.earn, TONE.link, TONE.shop, TONE.send, TONE.swap, "#f6f5f1"];

/** A wallet's own picture: ReeF's mark in four colours that its address picks. It is there to look at, not to tell one address from another by. */
export function WalletMark({ address, className = "" }: { address: string; className?: string }) {
  const at = (i: number) => parseInt(address.slice(2 + i * 2, 4 + i * 2), 16) || 0;
  const left = [...COLOURS];
  const drops = [0, 1, 2, 3].map((i) => left.splice(at(i) % left.length, 1)[0]!);
  return (
    <svg aria-hidden viewBox="-132 -132 264 264" className={className}>
      <rect x="-132" y="-132" width="264" height="264" rx="74" fill="#15151a" />
      <g transform={`rotate(${at(4) % 2 ? 45 : 0})`}>
        {drops.map((fill, i) => (
          <path key={fill} d={DROP} fill={fill} transform={`rotate(${i * 90})`} />
        ))}
      </g>
    </svg>
  );
}
