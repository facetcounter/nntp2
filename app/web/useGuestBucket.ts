import { useMemo } from "react";
import type { GuestBucket } from "../../src/guests/hosts.ts";
import { bucketsIn, bucketsText, GUEST_BUCKET, GUEST_BUCKETS, withoutBucket } from "../../src/guests/remembered.ts";
import { useChangePreferences, useMemory } from "./queries.ts";
import { useStored } from "./useStored.ts";

/**
 * The buckets that the user hosts guests in, each with its guests, from their
 * private memory. The verbs of `guest` keep them there. No sign-in is ever in it.
 */
export function useGuestBucket() {
  const { isLoading } = useMemory();
  const [text] = useStored(GUEST_BUCKETS);
  const [older] = useStored(GUEST_BUCKET);
  const change = useChangePreferences();
  const buckets = useMemo(() => bucketsIn(text, older), [text, older]);
  return {
    /** Whether nobody knows yet. */
    isLoading,
    buckets,
    /** Takes the bucket out of the memory. Asks no host. */
    forget: (at: GuestBucket) =>
      change({
        // From the list as it is then: a command can have added to it since this page read it.
        changes: (now) => ({
          [GUEST_BUCKETS]: bucketsText(withoutBucket(bucketsIn(now[GUEST_BUCKETS], now[GUEST_BUCKET]), at)),
          [GUEST_BUCKET]: null,
        }),
      }),
  };
}
