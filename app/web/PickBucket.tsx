/** Which bucket of the account guests publish in. */
import { useState } from "react";
import { GUEST_HOST_NAMES, type GuestBucket } from "../../src/guests/hosts.ts";
import type { Buckets } from "../types.ts";
import { BucketBox, RegionBox } from "./BucketFields.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import type { useGuests } from "./useGuests.ts";

/**
 * Lists what `list` has, with `own`, the bucket where the user publishes, first. Has a box for the name when the sign-in
 * may not list them, and at Amazon one for the region when the host did not say it.
 */
export function PickBucket(props: {
  guests: ReturnType<typeof useGuests>;
  list: Buckets;
  own: GuestBucket | undefined;
}) {
  const { guests, list, own: anywhere } = props;
  const { host, isBusy } = guests;
  const own = anywhere?.host === host ? anywhere : undefined;
  const isOwn = ({ bucket }: { bucket: string }) => bucket === own?.bucket;
  const found = list.buckets && [...list.buckets].sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)));
  const offersOwn = own !== undefined && (found === undefined || found.some(isOwn));
  const [bucket, setBucket] = useState(offersOwn ? own.bucket : "");
  const [typed, setTyped] = useState(offersOwn ? (own.region ?? "") : "");
  const its = found?.find((one) => one.bucket === bucket)?.region;
  // Backblaze says it at each sign-in.
  const asksRegion = host === "aws" && its === undefined && (found === undefined || bucket !== "");
  const region = its ?? (asksRegion ? typed.trim() : undefined);
  const name = GUEST_HOST_NAMES[host];
  if (found?.length === 0) {
    return (
      <>
        <p>
          There are no buckets in this account. Make one at {name} first, and let people read it, as the README says
          under &ldquo;Setting up a bucket&rdquo;.
        </p>
        <ErrorText error={guests.error} />
      </>
    );
  }
  return (
    <form
      aria-label="Bucket for your guests"
      onSubmit={(e) => {
        e.preventDefault();
        void guests.pick({ host, bucket: bucket.trim(), ...(region === undefined ? {} : { region }) });
      }}
    >
      {found === undefined ? (
        <>
          <p>This sign-in may not list your buckets, so give the name of the one for your guests.</p>
          <BucketBox value={bucket} onChange={setBucket} readOnly={isBusy} />
        </>
      ) : (
        <Field label="Bucket for your guests">
          {(control) => (
            <select
              {...control}
              value={bucket}
              onChange={(e) => {
                setBucket(e.target.value);
                setTyped("");
              }}
              required
            >
              {!offersOwn && <option value="">Choose one</option>}
              {found.map((one) => (
                <option key={one.bucket} value={one.bucket}>
                  {one.bucket}
                  {isOwn(one) ? ", where you publish" : one.region !== undefined && `, in ${one.region}`}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {asksRegion && <RegionBox host="aws" value={typed} onChange={setTyped} readOnly={isBusy} />}
      <Hint>It has to be one that people can read. Each guest gets a folder in it, and what is there stays.</Hint>
      <ErrorText error={guests.error} />
      <Actions>
        <Button
          type="submit"
          busy={guests.looks !== undefined}
          waiting="Looking…"
          disabled={bucket.trim() === "" || region === "" || (isBusy && guests.looks === undefined)}
        >
          Use this bucket
        </Button>
      </Actions>
    </form>
  );
}
