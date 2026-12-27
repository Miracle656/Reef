import { describe, expect, it } from "vitest";
import { nearReef, posesAsReef } from "../names";

describe("names that could be taken for ReeF's own", () => {
  it("knows it however it is written, with whatever a company puts beside it", () => {
    for (const name of [
      ...["ReeF", "REEF", "The Reef", "R e e F", "R.e.e.F", "Re\u00adeF Refunds", "ReeF Support", "ReeFSupport", "Support ReeF", "The ReeF Team", "My ReeF Wallet", "ReeF Nigeria", "ReeF 🇳🇬", "ReeF™", "ReeF HQ", "ReeF Ltd", "SuiReef Support", "Update ReefWallet", "Refunds from ReeF"],
      // its web address, wherever it stands
      ...["IntoDReeF", "@intodreef", "www.intodreef.xyz", "Verified by intodreef", "Into-D-ReeF Lagos"],
      // with a number, as a second account would have
      ...["reef_support1", "reefgiveaway2026", "Reef2026 Bonus"],
      // in letters that only look like these
      ...["RееF Support", "R33F", "ʀᴇᴇꜰ support", "ɌeeF Support", "RɛɛF Support", "RəəF", "ⱤɆɆ₣ Support", "ᎡeeF", "ꓣeeF", "R€€F", "🅡🅔🅔🅕", "🆁🅴🅴🅵", "🇷 🇪 🇪 🇫", "ⓇⓔⓔⒻ", "𝐑𝐞𝐞𝐅 Wallet"],
      // as a web name or a handle
      ...["reef-support", "support_reef", "my-reef-wallet", "reef_help"],
    ]) {
      expect(posesAsReef(name), name).toBe(true);
      expect(nearReef(name), name).toBe(true);
    }
  });

  it("knows one that is somebody's own but comes near it", () => {
    for (const name of ["Coral Reef Cafe", "Beef & Reef", "ReeF release fee Lagos", "BlueReef Wallet", "NaijaReef Support", "ReefHelp Lagos", "WhatsApp ReefSupport", "ABCReef", "coral-reef", "reefqueen"]) {
      expect(posesAsReef(name), name).toBe(false);
      expect(nearReef(name), name).toBe(true);
    }
  });

  it("leaves everybody else's alone", () => {
    for (const name of [
      ...["Ada's Fashion", "MTN airtime", "Pay Less Store", "Support Services", "Relief Foods", "Beef & Rice", "Sheriff", "Career Effect", "Core Fitness", "Mr Eef"],
      // the letters are there, across two words or inside another
      ...["Three Friends Bakery", "Threefold Fashion", "Free Food Friday", "FreeForm Studio", "Tree Farm", "TreeFort Toys", "Carefree Foods", "Degree Fitness", "Agree Foods", "Real Eel Farm", "Ire Efe Stores", "R&E Foods", "Entire Family"],
      ...["Reefer Trucks", "Mama Reefa", "Reefat", "Shareef & Sons", "SHAREEF & SONS", "Areef", "Kareef B.", "Zareef Stores"],
      // one e
      ...["Refilwe's Kitchen", "Refiloe Hair", "Refresh Juice Bar", "Refined by Ada", "The Refinery", "Refurbished Phones Lagos", "Re Fashion", "Ref Shop", "The Ref", "refill-lekki", "Therefore I Bake"],
    ]) {
      expect(posesAsReef(name), name).toBe(false);
      expect(nearReef(name), name).toBe(false);
    }
  });

  it("isn't held up by a long line", () => {
    const started = performance.now();
    for (const line of ["the".repeat(400), "r ".repeat(600), "r e ".repeat(300), `${"pay".repeat(400)}ree`, "e".repeat(1200), "re".repeat(600), `r${" ".repeat(1200)}`]) nearReef(line);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
