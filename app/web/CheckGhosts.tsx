import type { GhostCheck, ItemView } from "../types.ts";
import { Notice } from "./common.tsx";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useCheckGhosts, useFeed, useGhostProgress, useHideGhosts } from "./queries.ts";
import { TellHost } from "./AskFirst.tsx";
import { ghostsPage } from "./usePage.ts";
import { useAskFirst } from "./useAskFirst.ts";

/** What a check of `who`'s post found, in words. */
export function checkResult(who: string, { of, failed, replies }: GhostCheck): string {
  if (of === 0) return `${who} follows nobody whom you do not.`;
  const found = replies === 0 ? "No replies from ghosts." : `Replies from ghosts: ${replies}.`;
  return failed === 0 ? found : `${found} ${failed} of ${of} repositories could not be read.`;
}

/**
 * Under a connection's public post: looks for replies to it from people whom
 * its author follows and you do not, and takes what it found out again. Under
 * a post of yours, takes out what lookups found in its thread. `ghosts` says
 * whether anything in the thread was found in a ghost's repository.
 */
export function CheckGhosts({ post, ghosts }: { post: ItemView; ghosts: boolean }) {
  // A reply to a private post is private.
  if (post.ghost || post.private !== undefined) return null;
  // The ghosts are the people its author follows.
  if (post.mine) return ghosts ? <Hide post={post} /> : null;
  return <Check post={post} ghosts={ghosts} />;
}

function Hide({ post }: { post: ItemView }) {
  const hide = useHideGhosts();
  return (
    <div className="check-ghosts small">
      <button className="link small" onClick={() => hide.mutate(everyVersion(post))}>
        Hide ghosts
      </button>
    </div>
  );
}

function Check({ post, ghosts }: { post: ItemView; ghosts: boolean }) {
  const ref = everyVersion(post);
  const check = useCheckGhosts();
  const hide = useHideGhosts();
  const found = useFeed().data?.checks?.[ref];
  const progress = useGhostProgress(ref, check.submittedAt, check.isPending);
  const told = useAskFirst("ghosts", () => check.mutate(ref));
  const doing = progress && progress.of > 0 ? `Checked ${progress.checked} of ${progress.of}` : "Checking…";
  return (
    <div className="check-ghosts small">
      <div className="row">
        {/* Not `disabled`, which would take the focus away from whoever pressed it. */}
        <button
          className="link small"
          aria-disabled={check.isPending}
          onClick={() => {
            if (!check.isPending) told.start();
          }}
        >
          {check.isPending ? doing : "Check for ghosts"}
        </button>
        {(found !== undefined || ghosts) && !check.isPending && (
          <button className="link small" onClick={() => hide.mutate(ref)}>
            Hide ghosts
          </button>
        )}
      </div>
      <Notice className="muted">{found && checkResult(post.name ?? shortKey(post.author), found)}</Notice>
      {found !== undefined && found.failed > 0 && <a href={ghostsPage(post.author)}>See why they could not be read</a>}
      <TellHost asked={told} />
    </div>
  );
}
