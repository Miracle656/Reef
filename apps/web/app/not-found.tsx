import type { Metadata } from "next";
import { Lost, WAY, WAY_QUIET } from "@/components/lost";

export const metadata: Metadata = { title: "ReeF: nothing here" };

/** An address inside ReeF that isn't a page. */
export default function NotFound() {
  return (
    <Lost
      tone="shop"
      words={["Nothing", "here."]}
      actions={
        <>
          <a href="/" className={WAY}>
            Go home
          </a>
          <a href="/docs" className={WAY_QUIET}>
            How ReeF works
          </a>
        </>
      }
    >
      This address isn&apos;t a page on ReeF. It may be mistyped, or the page may have moved.
    </Lost>
  );
}
