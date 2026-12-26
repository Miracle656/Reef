import { describe, expect, it } from "vitest";
import * as cashout from "../cashout/index";

describe("an amount counting up", () => {
  it("keeps its sign and grouping while it climbs", () => {
    expect(cashout.countUp("₦22,312", 0)).toBe("₦0");
    expect(cashout.countUp("₦22,312", 0.5)).toBe("₦11,156");
    expect(cashout.countUp("$1,250,000", 0.999)).toBe("$1,248,750");
  });

  it("lands exactly on the real figure", () => {
    expect(cashout.countUp("$1,250,000", 1)).toBe("$1,250,000");
    // never past it, however late the last frame is
    expect(cashout.countUp("$120", 1.4)).toBe("$120");
  });

  it("starts fast and settles gently", () => {
    expect(cashout.countUp("$1,000", cashout.easeOut(0.5))).toBe("$875");
    expect([cashout.easeOut(0), cashout.easeOut(1), cashout.easeOut(2)]).toEqual([0, 1, 1]);
  });
});
