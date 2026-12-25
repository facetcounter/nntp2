/** Finding the site to publish to, at a host that takes a whole site at once. */
import { defaultSite } from "../deploys/firebase.ts";
import { filesAt } from "../staticaddress.ts";
import type { SiteSettings } from "../targets/target.ts";
import { siteSecret } from "./target.ts";

export interface SiteRequest {
  /** The name of the sign-in. */
  readonly signIn: string;
  /** The address that the user expects, such as from another computer. */
  readonly location?: string;
}

/** The default site of the project that the key file names. Makes nothing. Throws when it is not the one at `location`. */
export async function connectSite({
  signIn,
  location,
}: SiteRequest): Promise<{ readonly location: string; readonly target: SiteSettings }> {
  const kind = "firebase";
  const site = await defaultSite(siteSecret({ kind, signIn }), signIn);
  if (location !== undefined && filesAt(location) !== filesAt(site.location)) {
    throw new Error(`the site of the project of the key file is ${site.location}, and not ${location}`);
  }
  return { location: site.location, target: { kind, site: site.id, signIn } };
}
