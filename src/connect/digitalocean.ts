/** DigitalOcean Spaces, for `repository connect`. It signs in with a key, and each file is made public as it is put. Node only. */
import { HostRefusal, inXml, type S3Key, sender } from "../targets/s3.ts";
import { advised, AGAIN, ConnectError, type Connection, mayNot, NameTaken } from "./host.ts";

export function digitalocean(key: S3Key, region: string): Connection {
  const endpoint = `https://${region}.digitaloceanspaces.com`;
  const send = sender(region, key);
  return {
    async who() {
      const what = "sign in to DigitalOcean";
      const answer = await advised(
        () => send(what, { method: "GET", url: new URL(`${endpoint}/`), headers: {} }),
        () => "Check the key id and the secret, that the key has full access, and the region.",
      );
      const text = await answer.text();
      if (!/<ListAllMyBucketsResult[\s>]/.test(text)) {
        throw new ConnectError(`could not ${what}: that is not what it answers. Check the region.`);
      }
      const [owner] = /<Owner>[\s\S]*?<\/Owner>/.exec(text) ?? [""];
      const name = inXml(owner, "DisplayName")[0] ?? inXml(owner, "ID")[0];
      return `the DigitalOcean account${name === undefined || name === "" ? " of that key" : ` ${name}`}`;
    },
    async make(bucket) {
      const what = `make the bucket ${bucket}`;
      try {
        const answer = await send(what, { method: "PUT", url: new URL(`${endpoint}/${bucket}`), headers: {} });
        await answer.body?.cancel();
        if (answer.status === 404)
          throw new ConnectError(`could not ${what}: there is no such region. Give another one, and connect again.`);
      } catch (e) {
        if (!(e instanceof HostRefusal)) throw e;
        if (e.code === "BucketAlreadyExists") throw new NameTaken(e.message);
        if (e.code !== "BucketAlreadyOwnedByYou") {
          await advised(
            () => Promise.reject(e),
            (code) => (code === "AccessDenied" ? mayNot("full access, and not that to a single bucket") : AGAIN),
          );
        }
      }
      return {
        settings: { endpoint, region, bucket, publicRead: true },
        location: `files+https://${bucket}.${region}.digitaloceanspaces.com/`,
      };
    },
    // Nothing for the whole bucket: `publicRead` has each file made public as it is put.
    open: () => Promise.resolve(),
  };
}
