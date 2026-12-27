import { coloursOf } from "@/lib/tones";
import { DROP } from "./reef-mark";

/** A wallet's own picture: ReeF's mark in four colours that its address picks. It is there to look at, not to tell one address from another by. */
export function WalletMark({ address, className = "" }: { address: string; className?: string }) {
  const turned = (parseInt(address.slice(10, 12), 16) || 0) % 2 === 1;
  return (
    <svg aria-hidden viewBox="-132 -132 264 264" className={className}>
      <rect x="-132" y="-132" width="264" height="264" rx="74" fill="#15151a" />
      <g transform={`rotate(${turned ? 45 : 0})`}>
        {coloursOf(address).map((fill, i) => (
          <path key={fill} d={DROP} fill={fill} transform={`rotate(${i * 90})`} />
        ))}
      </g>
    </svg>
  );
}
