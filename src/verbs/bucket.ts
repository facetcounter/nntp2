/** The buckets in an account of the user's, where they can host guests. The sign-in is used for the one call, and kept nowhere. */
import { awsAccount } from "../guests/aws.ts";
import { backblazeAccount } from "../guests/backblaze.ts";
import type { GuestHostName } from "../guests/hosts.ts";
import type { Buckets } from "../views.ts";
import { asking, hostField, keyFor, type SignedIn, signInFields, whoIs } from "./guest.ts";
import { onlyFields } from "./input.ts";
import { defineVerb, type Paths } from "./verb.ts";

interface Request {
  readonly host: GuestHostName;
  readonly given: SignedIn;
}

/** Lists the buckets, with the region of each. Without `buckets` in the result, the sign-in may not list them. */
export const bucketList = defineVerb<Request, Buckets>({
  thing: "bucket",
  action: "list",
  changes: false,
  network: true,
  input(input) {
    onlyFields(input, "host", "signIn", "keyId", "secret");
    const host = hostField(input);
    return { host, given: signInFields(input) };
  },
  run: (paths, request) => asking(list(paths, request)),
});

async function list(paths: Paths, { host, given }: Request): Promise<Buckets> {
  const key = await keyFor(paths, host, given);
  const account = host === "aws" ? awsAccount(key) : backblazeAccount(key);
  const who = await whoIs(account, host, given, key);
  const buckets = await account.buckets();
  return { who, ...(buckets === undefined ? {} : { buckets }) };
}
