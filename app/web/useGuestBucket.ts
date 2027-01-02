import { useMemo } from "react";
import type { GuestBucket } from "../../src/guests/hosts.ts";
import { GUEST_BUCKET, rememberedIn, rememberedText } from "../../src/guests/remembered.ts";
import { useMemory } from "./queries.ts";
import { useStored } from "./useStored.ts";

/**
 * The bucket that the user hosted guests in last, and the name of the profile
 * that signed in, from their private memory. No sign-in is ever in it.
 */
export function useGuestBucket() {
  const { isLoading } = useMemory();
  const [text, keep] = useStored(GUEST_BUCKET);
  const kept = useMemo(() => rememberedIn(text), [text]);
  return {
    /** Whether nobody knows yet. */
    isLoading,
    kept,
    remember: (at: GuestBucket, signIn?: string) => {
      const next = rememberedText({ at, ...(signIn === undefined ? {} : { signIn }) });
      if (next !== text) keep(next);
    },
  };
}
