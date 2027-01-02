/** The buckets in an account of the user's at Amazon, where they can host guests. The sign-in is used for the one call, and kept nowhere. */
import { awsAccount } from "../guests/aws.ts";
import type { Buckets } from "../views.ts";
import { asking, hostField, keyFor, type SignedIn, signInFields, whoIs } from "./guest.ts";
import { onlyFields } from "./input.ts";
import { defineVerb, type Paths, Refused } from "./verb.ts";

/** Lists the buckets, with the region of each. Without `buckets` in the result, the sign-in may not list them. */
export const bucketList = defineVerb<SignedIn, Buckets>({
  thing: "bucket",
  action: "list",
  changes: false,
  network: true,
  input(input) {
    onlyFields(input, "host", "signIn", "keyId", "secret");
    if (hostField(input) !== "aws") {
      throw new Refused(
        'there is no bucket to pick at backblaze: "nntp2 hosting create backblaze" makes one. Buckets are listed at aws alone.',
      );
    }
    return signInFields(input);
  },
  run: (paths, given) => asking(list(paths, given)),
});

async function list(paths: Paths, given: SignedIn): Promise<Buckets> {
  const key = await keyFor(paths, given);
  const account = awsAccount(key);
  const who = await whoIs(account, given, key);
  const buckets = await account.buckets();
  return { who, ...(buckets === undefined ? {} : { buckets }) };
}
