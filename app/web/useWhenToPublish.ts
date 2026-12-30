import { useState } from "react";
import { useAtOnce, useChoosePublish, usePublishState } from "./queries.ts";

/** What publishing at once does, beside each place that chooses it. */
export const AT_ONCE_MEANS =
  "Everything you do is published as soon as it is saved, and then the app fetches. " +
  "It also fetches by itself every so often while its page is open, unless you turn that off under Settings. Nothing is published by a timer.";

/**
 * Choosing when what you write is published, for `PublishBar` and for
 * "Settings". "At once" asks first: while `asking` holds what waits, the
 * caller shows it in `ConfirmAtOnce`. Going back asks nothing.
 */
export function useWhenToPublish() {
  const atOnce = useAtOnce();
  const choose = useChoosePublish();
  const { data: state } = usePublishState();
  const [open, setOpen] = useState(false);
  const asking = open ? state : undefined;
  return {
    atOnce,
    /** Whether at once can be chosen: the question shows what waits, so that has to be known. */
    ready: state !== undefined,
    set: (to: boolean) => (to ? setOpen(true) : choose.mutate({ publish: "on-demand" })),
    asking,
    confirm: () => {
      if (asking === undefined) return;
      setOpen(false);
      choose.mutate({ publish: "at-once", confirm: true, shown: asking.hash });
    },
    cancel: () => setOpen(false),
    error: choose.error,
  };
}
