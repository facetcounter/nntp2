/** Firebase Hosting, as a host that takes a whole site at once. Node only. */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { howToSignIn } from "../destination.ts";
import { readKeyFile, type ServiceAccount, tokens } from "./googlekey.ts";
import { type Ask, asker, givenUp, isObject, objectsIn, type SiteHost, textIn } from "./host.ts";

const NAME = "Firebase Hosting";
const API = "https://firebasehosting.googleapis.com/v1beta1";
/** The label of every version that nntp2 makes, by which it knows them. */
const LABEL = ["made-by", "nntp2"] as const;
/** The states of a version that is gone, or that Google deletes by itself. */
const GONE: readonly unknown[] = ["DELETED", "ABANDONED", "EXPIRED"];
/** How many files one request may name. */
const MOST = 1000;

const ask = (account: ServiceAccount, signIn: string): Ask => {
  const howTo = `The service account needs the role "Firebase Hosting Admin". ${howToSignIn({ firebase: signIn })}`;
  return asker(NAME, tokens(account, howTo), howTo);
};

/** Everything in the field `key` of a list that comes in pages. */
async function pages(request: Ask, what: string, url: string, key: string): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  let more: string | undefined;
  do {
    const at = more === undefined ? url : `${url}&pageToken=${encodeURIComponent(more)}`;
    const answer = await request(what, { method: "GET", url: at });
    if (answer === undefined) throw new Error(`could not ${what}: ${NAME} has no such site`);
    all.push(...objectsIn(answer[key]));
    const next = answer["nextPageToken"];
    if (typeof next === "string" && next === more) throw new Error(`could not ${what}: the list does not end`);
    more = typeof next === "string" && next !== "" ? next : undefined;
  } while (more !== undefined);
  return all;
}

/** The default site of the project that the key file names, with its address as `location` has it. Makes nothing. */
export async function defaultSite(keyFile: string, signIn: string): Promise<{ id: string; location: string }> {
  const account = await readKeyFile(keyFile);
  const project = `${API}/projects/${encodeURIComponent(account.project)}/sites?pageSize=100`;
  const sites = await pages(ask(account, signIn), "list the sites of your project", project, "sites");
  const site = sites.find((one) => one["type"] === "DEFAULT_SITE");
  if (site === undefined) {
    throw new Error(
      "the project of the key file has no site yet. Make it at https://console.firebase.google.com/project/_/hosting/sites, then do this again.",
    );
  }
  const id = textIn(site, "name", NAME).split("/").at(-1)!;
  return { id, location: `files+https://${new URL(textIn(site, "defaultUrl", NAME)).host}/` };
}

/** The site `id`, signed in to with the key file at `keyFile`. `signIn` is the name of that sign-in. */
export async function firebase(id: string, keyFile: string, signIn: string): Promise<SiteHost> {
  const request = ask(await readKeyFile(keyFile), signIn);
  const site = `sites/${encodeURIComponent(id)}`;

  /** As `request`, for what has to be there. */
  async function must(...given: Parameters<Ask>): Promise<Record<string, unknown>> {
    const answer = await request(...given);
    if (answer === undefined) throw new Error(`could not ${given[0]}: ${NAME} has no such site or version`);
    return answer;
  }

  const host: SiteHost = {
    name: NAME,
    page: `https://console.firebase.google.com/project/_/hosting/sites/${encodeURIComponent(id)}`,
    pack: (bytes) => {
      // Images do not get smaller, and packing every one for each publish takes minutes. So nothing is made smaller.
      const body = new Uint8Array(gzipSync(bytes, { level: 0 }));
      // The system that packed it, which is the one thing in it that differs between two computers. 255 is "unknown".
      body[9] = 255;
      return { hash: createHash("sha256").update(body).digest("hex"), body };
    },
    async live() {
      const url = `${API}/${site}/channels/live`;
      const { release } = await must("read what your site shows", { method: "GET", url });
      // A site that is turned off has a release with no version.
      return isObject(release) && isObject(release["version"]) ? textIn(release["version"], "name", NAME) : undefined;
    },
    async shows() {
      const version = await host.live();
      if (version === undefined) return [];
      const what = "read what your site shows";
      const files = await pages(request, what, `${API}/${version}/files?pageSize=${MOST}`, "files");
      return files.map((file) => textIn(file, "path", NAME).replace(/^\//, ""));
    },
    async start(files) {
      const what = "start a new version of your site";
      const version = textIn(
        await must(what, {
          method: "POST",
          url: `${API}/${site}/versions`,
          json: { labels: { [LABEL[0]]: LABEL[1] } },
        }),
        "name",
        NAME,
      );
      const all = [...files];
      const needs = new Set<string>();
      let uploadTo: string | undefined;
      try {
        for (let i = 0; i < all.length; i += MOST) {
          const some = Object.fromEntries(all.slice(i, i + MOST).map(([file, hash]) => [`/${file}`, hash]));
          const url = `${API}/${version}:populateFiles`;
          const answer = await must(what, { method: "POST", url, json: { files: some } });
          // Left out when there are none.
          const lacks = answer["uploadRequiredHashes"];
          for (const hash of Array.isArray(lacks) ? lacks : []) needs.add(String(hash));
          if (typeof answer["uploadUrl"] === "string") uploadTo = answer["uploadUrl"];
        }
        // The token goes there too.
        if (uploadTo !== undefined && !/^https:\/\/[a-z0-9.-]+\.googleapis\.com\//.test(uploadTo)) {
          throw new Error(`could not ${what}: the files would go to an address that is not Google's`);
        }
      } catch (e) {
        throw await givenUp(host, version, e);
      }
      return { id: version, needs: [...needs], ...(uploadTo === undefined ? {} : { uploadTo }) };
    },
    async send({ uploadTo }, file, { hash, body }) {
      const what = `send ${file}`;
      if (uploadTo === undefined) throw new Error(`could not ${what}: ${NAME} did not say where it goes`);
      await must(what, { method: "POST", url: `${uploadTo}/${hash}`, bytes: body });
    },
    async show({ id: version }) {
      const what = "finish the new version of your site";
      await must(what, { method: "PATCH", url: `${API}/${version}?updateMask=status`, json: { status: "FINALIZED" } });
      const url = `${API}/${site}/releases?versionName=${encodeURIComponent(version)}`;
      await must(what, { method: "POST", url, json: {} });
      if ((await host.live()) !== version) {
        throw new Error(`${NAME} has the new version of your site, and people do not get it. Publish again.`);
      }
    },
    async versions() {
      const what = "list the versions of your site";
      const all = await pages(request, what, `${API}/${site}/versions?pageSize=100`, "versions");
      return all
        .filter((one) => !GONE.includes(one["status"]))
        .map((one) => {
          const labels = one["labels"];
          return { id: textIn(one, "name", NAME), ours: isObject(labels) && labels[LABEL[0]] === LABEL[1] };
        });
    },
    async drop(version) {
      await request("delete a version of your site", { method: "DELETE", url: `${API}/${version}` });
    },
  };
  return host;
}
