"use client";

import { useRef } from "react";
import Link from "next/link";
import type { Post } from "@umbra/core";
import { useSocialAccount } from "@/lib/account";
import { TAKEN_BACK, type Taken } from "@/lib/drafts";
import { useProfile } from "@/lib/people";
import { toneOf } from "@/lib/tones";
import { Composer } from "./compose-box";
import { FeedState, PREVIEW, useFeedReady } from "./feed-ready";
import { Job } from "./job";
import { Sheet } from "./sheet";
import { toast } from "./toaster";

/** A pop-up to write in, on the writer's own colour. It keeps what was written, and stays open only while the passkey is asked. */
function ComposeSheet({ open, onClose, title, quote }: { open: boolean; onClose: () => void; title: string; quote?: Post }) {
  const me = useSocialAccount()?.address;
  const mine = useProfile(me);
  const ready = useFeedReady();
  const stop = useRef<() => Taken>(() => "nothing");
  const close = () => {
    const how = stop.current();
    if (how === "asking") return;
    if (how === "taken") toast(TAKEN_BACK);
    onClose();
  };
  if (!me) return null;
  return (
    <Sheet open={open} onClose={close} label={title}>
      <Job
        tone={toneOf(me)}
        title={title}
        note={PREVIEW}
        top={
          <div className="flex flex-1 flex-col justify-center">
            {ready.data?.canPost === false ? (
              <FeedState />
            ) : mine.data === null ? (
              <NameFirst />
            ) : (
              <Composer
                quote={quote}
                autoFocus
                empty={quote ? "Add your take" : undefined}
                label={quote ? "Your words about this post" : undefined}
                stop={stop}
                onPosted={onClose}
              />
            )}
          </div>
        }
      />
    </Sheet>
  );
}

/** Posting takes a profile, and this person hasn't made theirs. */
export const NameFirst = () => (
  <p className="text-[19px] font-bold leading-snug">
    <Link href="/onboarding" className="underline decoration-2 underline-offset-4">
      Pick a name
    </Link>{" "}
    first, so people know who is talking. It costs nothing.
  </p>
);

/** The nav's Compose. */
export const ComposeModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => <ComposeSheet open={open} onClose={onClose} title="New post" />;

/** Somebody's post, under one's own words. */
export const QuoteSheet = ({ post, open, onClose }: { post: Post; open: boolean; onClose: () => void }) => <ComposeSheet open={open} onClose={onClose} title="Quote this post" quote={post} />;
