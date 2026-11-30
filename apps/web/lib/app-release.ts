import release from "./app-release.json";

/**
 * The newest ReeF app there is to install, per platform. The phone app asks for
 * this (`/api/app-release`) and offers the download when its own build number
 * is lower; the web's About page links to it.
 *
 * To put out a new Android build: build it, then set `build` to its version
 * code, `url` to its download and say what changed in `notes`, and deploy the
 * web. Phones find out the next time About is opened.
 */
export interface AppRelease {
  /** the version people see, e.g. "0.2.0" */
  version: string;
  /** Android's version code: goes up by one with every build, and is what "newer" means */
  build: number;
  /** where the app file is downloaded from */
  url: string;
  /** the day it came out, YYYY-MM-DD */
  released: string;
  /** what changed, a line each */
  notes: string[];
}

export const appRelease: { android?: AppRelease } = release;
