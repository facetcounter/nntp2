import { useState } from "react";
import type { MotionView, SignedResult } from "../types.ts";
import { useFeedBusy, usePullVoters, useResultToSign, useSignResult, useVote } from "./queries.ts";

/** What waits for an answer: whether to read voters whom the user does not follow, or whether to sign a result. */
export type Asked =
  { readonly kind: "fetch"; readonly question: string } | { readonly kind: "sign"; readonly result: SignedResult };

/** The motion's key without its version, as the verbs take it. */
export const motionRef = (motion: Pick<MotionView, "key">) => motion.key.replace(/\/1$/, "");

/**
 * What the user can do with a vote: choose an option and vote, fetch the votes
 * of voters they do not follow, and sign the result once voting is over.
 * Signing fetches the votes first, and shows the result before it signs it.
 */
export function useMotion(motion: MotionView) {
  const ref = motionRef(motion);
  const [choice, setChoice] = useState<number | "abstain">();
  const [asked, setAsked] = useState<Asked>();
  const vote = useVote();
  const pull = usePullVoters();
  const toSign = useResultToSign();
  const sign = useSignResult();
  const feedBusy = useFeedBusy();
  const working = vote.isPending || pull.isPending || toSign.isPending || sign.isPending;
  const reset = () => [vote, pull, toSign, sign].forEach((m) => m.reset());

  const fetchVotes = async () => {
    reset();
    const { question } = await pull.mutateAsync({ ref });
    if (question !== undefined) setAsked({ kind: "fetch", question });
  };
  const startSigning = async () => {
    reset();
    // A voter is never asked first: they are read for every vote that names them.
    await pull.mutateAsync({ ref });
    setAsked({ kind: "sign", result: await toSign.mutateAsync(ref) });
  };
  // What failed is in `error`.
  const quietly = (work: () => Promise<unknown>) => () => void work().catch(() => undefined);

  return {
    choice,
    setChoice,
    /** Whether the user can vote now. */
    canVote: motion.todo === "vote",
    /** Whether the user can sign a result: they may vote, voting is over and the result is not final. */
    canSign: motion.voter && motion.over && !motion.final,
    vote: () => {
      if (choice === undefined) return;
      reset();
      vote.mutate({ ref, choice });
    },
    fetchVotes: quietly(fetchVotes),
    startSigning: quietly(startSigning),
    asked,
    /** Says yes to what was asked. */
    agree: () => {
      if (asked === undefined) return;
      setAsked(undefined);
      if (asked.kind === "fetch") pull.mutate({ ref, confirm: true });
      else sign.mutate({ ref, shown: asked.result.shown });
    },
    cancel: () => setAsked(undefined),
    busy: feedBusy || working,
    error: vote.error ?? pull.error ?? toSign.error ?? sign.error,
  };
}
