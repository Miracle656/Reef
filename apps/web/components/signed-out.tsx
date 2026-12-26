import type { ReactNode } from "react";
import type { Tone } from "@/lib/tones";
import { Job, JobPage } from "./job";
import { PasskeySignIn } from "./passkey-sign-in";
import { ReefMark } from "./reef-mark";

/** A page that is about your own wallet, for someone who hasn't opened one here: what it is, very large, and the way in. */
export function SignedOut({ tone, words, title, children, note }: { tone: Tone; /** the page's name, a line each */ words: readonly string[]; title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <JobPage href="">
      <Job
        tone={tone}
        title={title}
        quiet
        full
        top={
          <>
            <p className="flex items-center gap-2.5 text-[24px] font-black tracking-[-0.03em]">
              <ReefMark size={34} tone="current" /> ReeF
            </p>
            <div className="mt-auto pt-10">
              <p aria-hidden className="pb-[0.07em] text-[clamp(64px,19vw,150px)] font-black leading-[0.86] tracking-[-0.018em]">
                {words.map((w) => (
                  <span key={w} className="block">
                    {w}
                  </span>
                ))}
              </p>
              <p className="mt-5 max-w-[560px] text-[19px] font-bold leading-snug">{children}</p>
              {note ? <p className="mt-1 max-w-[560px] text-[15px] font-medium">{note}</p> : null}
              <div className="mt-5 max-w-[560px]">
                <PasskeySignIn size="lg" look="open" />
              </div>
            </div>
          </>
        }
      />
    </JobPage>
  );
}
