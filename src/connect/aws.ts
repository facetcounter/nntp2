/** Amazon S3, for `repository connect`. It signs in with a key, and is asked only about the one bucket. Node only. */
import { createHash } from "node:crypto";
import { HostRefusal, inXml, type S3Key, sender } from "../targets/s3.ts";
import { advised, AGAIN, ConnectError, type Connection, mayNot, NameTaken, waitFor } from "./host.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

/** What to look at when Amazon refuses to make a bucket public, once its own switch is off. */
const ACCOUNT_BLOCKS =
  'Either the key may not change the policy of a bucket, or "Block public access" is on for your whole account. That ' +
  'one is in the console of Amazon S3, under "Block Public Access settings for this account". nntp2 changes nothing ' +
  "there. When that is put right, connect again: it goes on with the same bucket.";

/** What to do when Amazon refuses something that takes the permission `needs`. */
const adviceFor = (needs: string) => (code: string | undefined) => (code === "AccessDenied" ? mayNot(needs) : AGAIN);

/** Who is signed in, from the answer to `GetCallerIdentity`. */
export function accountIn(text: string): string {
  const [account] = inXml(text, "Account");
  if (account === undefined) throw new ConnectError("Amazon did not say whose key it is. Check the region.");
  const [arn] = inXml(text, "Arn");
  return `the Amazon account ${account}${arn === undefined ? "" : `, as ${arn.split(":").slice(5).join(":")}`}`;
}

export function aws(key: S3Key, region: string): Connection {
  const endpoint = `https://s3.${region}.amazonaws.com`;
  const s3 = sender(region, key);
  const put = async (what: string, address: string, body: string) => {
    const sent = bytes(body);
    const headers = {
      "content-type": "application/xml",
      // Amazon wants it with each change to what a bucket allows.
      "content-md5": createHash("md5").update(sent).digest("base64"),
    };
    const answer = await s3(what, { method: "PUT", url: new URL(`${endpoint}/${address}`), headers, body: sent });
    await answer.body?.cancel();
    if (answer.status === 404) throw new ConnectError(`could not ${what}: Amazon does not have that bucket. ${AGAIN}`);
  };
  return {
    async who() {
      const url = new URL(`https://sts.${region}.amazonaws.com/`);
      const body = bytes("Action=GetCallerIdentity&Version=2011-06-15");
      const headers = { "content-type": "application/x-www-form-urlencoded; charset=utf-8" };
      const ask = sender(region, key, undefined, "sts");
      const text = await advised(
        async () => (await ask("sign in to Amazon", { method: "POST", url, headers, body })).text(),
        () => "Check the key id and the secret, and that the region is one that your account has turned on.",
      );
      return accountIn(text);
    },
    async make(bucket) {
      // The first region is the one a bucket goes to when none is named, and Amazon refuses its name.
      const where =
        region === "us-east-1"
          ? ""
          : '<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
            `<LocationConstraint>${region}</LocationConstraint></CreateBucketConfiguration>`;
      try {
        await put(`make the bucket ${bucket}`, bucket, where);
      } catch (e) {
        if (!(e instanceof HostRefusal)) throw e;
        if (e.code === "BucketAlreadyExists") throw new NameTaken(e.message);
        if (e.code !== "BucketAlreadyOwnedByYou") await advised(() => Promise.reject(e), adviceFor("s3:CreateBucket"));
      }
      return {
        settings: { endpoint, region, bucket, publicRead: false },
        location: `files+https://${bucket}.s3.${region}.amazonaws.com/`,
      };
    },
    async open(bucket) {
      // The two about access lists stay on: nntp2 uses none.
      const isOff = () =>
        put(
          `turn off "Block public access" for ${bucket}`,
          `${bucket}?publicAccessBlock`,
          '<PublicAccessBlockConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
            "<BlockPublicAcls>true</BlockPublicAcls><IgnorePublicAcls>true</IgnorePublicAcls>" +
            "<BlockPublicPolicy>false</BlockPublicPolicy><RestrictPublicBuckets>false</RestrictPublicBuckets>" +
            "</PublicAccessBlockConfiguration>",
        );
      await advised(isOff, adviceFor("s3:PutBucketPublicAccessBlock"));
      const policy = JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Sid: "AnyoneCanReadAFile",
            Effect: "Allow",
            Principal: "*",
            Action: "s3:GetObject",
            Resource: `arn:aws:s3:::${bucket}/*`,
          },
        ],
      });
      let refused: HostRefusal | undefined;
      // The switch can take a moment, and until then the policy is refused.
      const letRead = () =>
        waitFor(async () => {
          try {
            await put(`let anyone read ${bucket}`, `${bucket}?policy`, policy);
            return true;
          } catch (e) {
            if (!(e instanceof HostRefusal) || e.code !== "AccessDenied") throw e;
            refused = e;
            return undefined;
          }
        });
      const done = await advised(letRead, () => AGAIN);
      if (done === undefined) throw new ConnectError(`${refused!.message}. ${ACCOUNT_BLOCKS}`);
    },
  };
}
