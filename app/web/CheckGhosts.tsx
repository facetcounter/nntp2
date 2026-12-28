import type { GhostCheck, ItemView, MissingView } from "../types.ts";
import { moveFocusToTop } from "./focus.ts";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useCheckGhosts, useFeed, useGhostProgress, useHideGhosts } from "./queries.ts";
import { TellHost } from "./AskFirst.tsx";
import { ghostsPage } from "./usePage.ts";
import { useAskFirst } from "./useAskFirst.ts";
import { Act } from "./ui/Act.tsx";
import { Notice } from "./ui/Notice.tsx";

/** What a check of `who`'s post found, in words. */
export function checkResult(who: string, { of, failed, replies }: GhostCheck): string {
  if (of === 0) return `${who} follows nobody whom you do not.`;
  const found = replies === 0 ? "No replies from ghosts." : `Replies from ghosts: ${replies}.`;
  return failed === 0 ? found : `${found} ${failed} of ${of} repositories could not be read.`;
}

/**
 * In the line of controls of a connection's public post: looks for replies to it from people whom
 * its author follows and you do not, and takes what it found out again. On
 * a post of yours, one of a ghost's and a placeholder, takes out what lookups
 * found in its thread. `ghosts` says whether anything under `top` was found in
 * a ghost's repository.
 */
export function CheckGhosts({ top, ghosts }: { top: ItemView | MissingView; ghosts: boolean }) {
  if (!("key" in top)) return ghosts ? <Hide post={top.ref} /> : null;
  // A lookup found it: nothing else puts a ghost's at the top of a thread.
  if (top.ghost) return <Hide post={everyVersion(top)} />;
  // A reply to a private post is private.
  if (top.private !== undefined) return null;
  // The ghosts are the people its author follows.
  if (top.mine) return ghosts ? <Hide post={everyVersion(top)} /> : null;
  return <Check post={top} ghosts={ghosts} />;
}

/** `post` is `<public key>/<contentid>` of what starts the thread. The button goes with what it hides. */
function Hide({ post }: { post: string }) {
  const hide = useHideGhosts();
  return (
    <Act
      busy={hide.isPending}
      // Not a callback of `mutate`, which is dropped when this is out of the page by then. `Operations` shows an error.
      onClick={({ currentTarget: button }) =>
        void hide.mutateAsync(post).then(
          () => moveFocusToTop(button),
          () => undefined,
        )
      }
    >
      Hide ghosts
    </Act>
  );
}

function Check({ post, ghosts }: { post: ItemView; ghosts: boolean }) {
  const ref = everyVersion(post);
  const check = useCheckGhosts();
  const found = useFeed().data?.checks?.[ref];
  const progress = useGhostProgress(ref, check.submittedAt, check.isPending);
  const told = useAskFirst("ghosts", () => check.mutate(ref));
  const doing = progress && progress.of > 0 ? `Checked ${progress.checked} of ${progress.of}` : "Checking…";
  return (
    <>
      <Act busy={check.isPending} waiting={doing} onClick={told.start}>
        Check for ghosts
      </Act>
      {(found !== undefined || ghosts) && !check.isPending && <Hide post={ref} />}
      {found !== undefined && found.failed > 0 && (
        <Act href={ghostsPage(post.author)}>See why they could not be read</Act>
      )}
      <Notice>{found && checkResult(post.name ?? shortKey(post.author), found)}</Notice>
      <TellHost asked={told} />
    </>
  );
}
