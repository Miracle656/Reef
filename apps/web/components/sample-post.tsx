import { toneOf } from "@/lib/tones";
import { GLYPH, Glyph } from "./glyph";
import { WalletMark } from "./wallet-mark";

/** Nobody's address: only the colours it picks. */
const NOBODY = "0x0501020300";

/** A post the way the feed draws one, for the landing page and the docs. It is only an example, so whoever shows it keeps it from screen readers. */
export function SamplePost({ className = "" }: { className?: string }) {
  return (
    <span className={`block rounded-[28px] p-5 text-[#15151a] md:rounded-[34px] md:p-6 ${className}`} style={{ background: toneOf(NOBODY) }}>
      <span className="block @container">
        <span className="flex items-center gap-[3cqw]">
          <WalletMark address={NOBODY} className="h-[13cqw] w-[13cqw] rounded-full" />
          <span className="text-[5.8cqw] font-bold leading-tight tracking-[-0.01em]">A sample post</span>
        </span>
        <span className="mt-[4cqw] block text-[14.2cqw] font-black leading-[0.98] tracking-[-0.018em]">Paid for lunch in dollars.</span>
        <span className="mt-[5.5cqw] flex gap-[2cqw]">
          {[GLYPH.reply, GLYPH.repost, GLYPH.drop, GLYPH.save, GLYPH.share].map((d) => (
            <span key={d} className={`grid h-[13cqw] w-[13cqw] place-items-center rounded-full last:ml-auto ${d === GLYPH.drop ? "bg-[#15151a] text-[#f6f5f1] [&_path]:fill-current" : "bg-[#15151a]/10"}`}>
              <Glyph d={d} className="h-[6cqw] w-[6cqw]" width={2.3} />
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}
