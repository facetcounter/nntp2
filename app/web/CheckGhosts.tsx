import type { GhostCheck, ItemView } from "../types.ts";
import { Notice } from "./common.tsx";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useCheckGhosts, useFeed, useGhostProgress, useHideGhosts } from "./queries.ts";
import { TellHost, TOLD } from "./TellHost.tsx";
import { ghostsPage } from "./usePage.ts";
import { useToldOnce } from "./useToldOnce.ts";

/** What a check of `who`'s post found, in words. */
export function checkResult(who: string, { of, failed, replies }: GhostCheck): string {
  if (of === 0) return `${who} follows nobody whom you do not.`;
  const found = replies === 0 ? "No replies from ghosts." : `Replies from ghosts: ${replies}.`;
  return failed === 0 ? found : `${found} ${failed} of ${of} repositories could not be read.`;
}

/**
 * Under a connection's public post: looks for replies to it from people whom
 * its author follows and you do not, and takes what it found out again.
 */
export function CheckGhosts({ post }: { post: ItemView }) {
  // The ghosts are the people its author follows. A reply to a private post is private.
  if (post.mine || post.ghost || post.private !== undefined) return null;
  return <Check post={post} />;
}

function Check({ post }: { post: ItemView }) {
  const ref = everyVersion(post);
  const check = useCheckGhosts();
  const hide = useHideGhosts();
  const found = useFeed().data?.checks?.[ref];
  const progress = useGhostProgress(ref, check.submittedAt, check.isPending);
  const told = useToldOnce(TOLD, () => check.mutate(ref));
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
        {found !== undefined && !check.isPending && (
          <button className="link small" onClick={() => hide.mutate(ref)}>
            Hide ghosts
          </button>
        )}
      </div>
      <Notice className="muted">{found && checkResult(post.name ?? shortKey(post.author), found)}</Notice>
      {found !== undefined && found.failed > 0 && <a href={ghostsPage(post.author)}>See why they could not be read</a>}
      <TellHost {...told} />
    </div>
  );
}
