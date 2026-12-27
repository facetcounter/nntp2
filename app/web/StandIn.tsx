/** The stand-in for a missing reply by a ghost, or for what one wrote at the top of a thread. See "Ghosts" in the app skill. */
import type { Feed, MissingView, StandInView, ThreadView } from "../types.ts";
import { GhostAuthor, nameOfGhost } from "./Ghost.tsx";
import { shortKey } from "./names.ts";
import { useFindGhost } from "./queries.ts";
import { TellHost } from "./AskFirst.tsx";
import { useAskFirst } from "./useAskFirst.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";

/** What a lookup of `ref` came to, in words, from the feed it gave. */
export function lookupResult(feed: Feed, ref: string): string {
  const next = [...feed.threads];
  for (let t = next.pop(); t !== undefined; t = next.pop()) {
    if (t.missing?.ref === ref && t.missing.ghost !== undefined) {
      const { top, problem = "" } = t.missing.ghost;
      return `${top ? "It was not found." : "The reply was not found."} ${problem}`.trim();
    }
    if (t.item?.key.startsWith(`${ref}/`)) {
      // Only a post starts a thread.
      return feed.threads.includes(t) ? "The post was found, and is in its place." : foundWords(t);
    }
    // Not `push(...)`: a stranger decides how many replies there are.
    for (const reply of t.replies) next.push(reply);
  }
  return "The reply was found, and is in another thread now.";
}

const foundWords = (t: ThreadView) =>
  t.replies.some((r) => r.missing?.ghost !== undefined)
    ? "The reply was found. One before it is missing too."
    : "The reply was found, and is in its place.";

/** The ghost who wrote a missing reply, as everywhere: the name a connection has for them, or the start of the key. */
const ghostName = (missing: MissingView, ghost: StandInView) => nameOfGhost(ghost.followed) ?? shortKey(missing.author);

/**
 * A missing reply by a ghost, or what is missing at the top of a thread, and "Look for it". `onResult` gets what a
 * lookup came to, in words. The reply may be in its place by then, and this
 * out of the page.
 */
export function StandIn({ missing, onResult }: { missing: MissingView; onResult: (said: string) => void }) {
  const ghost = missing.ghost!;
  const find = useFindGhost((feed) => onResult(lookupResult(feed, missing.ref)));
  const told = useAskFirst("ghosts", () => find.mutate(missing.ref));
  const name = ghostName(missing, ghost);
  return (
    <div className="by-ghost">
      {ghost.earlier && <Hint>Earlier replies may be missing.</Hint>}
      <Meta>
        {ghost.top ? "Something by someone you do not follow:" : "A reply by someone you do not follow:"}{" "}
        <GhostAuthor
          item={{ author: missing.author, ...(ghost.followed === undefined ? {} : { followed: ghost.followed }) }}
        />
      </Meta>
      {ghost.located ? (
        <Actions>
          {/* Not `disabled`, which would take the focus away from whoever pressed it. */}
          <Act
            aria-disabled={find.isPending}
            aria-label={
              find.isPending
                ? undefined
                : ghost.top
                  ? `Look for it: what ${name} wrote`
                  : `Look for it: the reply by ${name}`
            }
            onClick={() => {
              if (!find.isPending) told.start();
            }}
          >
            {find.isPending ? "Looking…" : "Look for it"}
          </Act>
          <Hint>This may read the repositories of several people.</Hint>
        </Actions>
      ) : (
        <Hint>None of your connections says where they publish.</Hint>
      )}
      {ghost.problem !== undefined && <Hint>{ghost.problem}</Hint>}
      <TellHost asked={told} />
    </div>
  );
}
