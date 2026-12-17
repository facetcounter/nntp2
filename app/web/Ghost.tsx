/** The ghost beside a name. See "Ghosts" in the app skill. */
import type { FollowerView, ItemView } from "../types.ts";
import { PublicKey } from "./common.tsx";
import { shortKey } from "./names.ts";
import { useGhostMark } from "./queries.ts";
import { ghostsPage } from "./usePage.ts";

/** A ghost in the colour of the text around it. A screen reader does not read it: whatever it is in has a name. */
function GhostIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      <path d="M8 1a5 5 0 0 0-5 5v9l1.7-1.5L6.3 15 8 13.5 9.7 15l1.6-1.5L13 15V6a5 5 0 0 0-5-5ZM6 5.2a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Zm4 0a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z" />
    </svg>
  );
}

/** What the ghost beside a connection's name says. `latest` is how many people they answered in the last fetch. */
export function ghostMarkLabel(who: string, latest: number): string {
  if (latest === 0) return `${who} answers people you do not follow`;
  return `${who} answered ${latest === 1 ? "1 person" : `${latest} people`} you do not follow in the last fetch`;
}

/**
 * Beside the name of a connection who answers people you do not follow: a
 * ghost that leads to those people, with how many of them the last fetch answered, if any.
 */
export function GhostMark({ publicKey, name }: { publicKey: string; name: string | undefined }) {
  const latest = useGhostMark(publicKey);
  if (latest === undefined) return null;
  const label = ghostMarkLabel(name ?? shortKey(publicKey), latest);
  return (
    <a className="ghost-mark" href={ghostsPage(publicKey)} aria-label={label} title={label}>
      <GhostIcon />
      {latest > 0 && <span aria-hidden="true">{latest}</span>}
    </a>
  );
}

/** A name that a connection has for a ghost, which is always said to be that connection's. Undefined with none. */
export function nameOfGhost(followed: FollowerView | undefined): string | undefined {
  const name = followed?.handle ?? followed?.alias;
  return name === undefined ? undefined : `${name}, as ${followerName(followed!)} follows them`;
}

export const followerName = ({ name, publicKey }: FollowerView): string => name ?? shortKey(publicKey);

/** Who wrote an item found in a ghost's repository, or a missing reply of theirs, and a way to what is known about them. */
export function GhostAuthor({ item: { author, followed } }: { item: Pick<ItemView, "author" | "followed"> }) {
  const name = nameOfGhost(followed);
  return (
    <span className="author">
      <span className="unseen">ghost </span>
      {name === undefined ? <PublicKey id={author} /> : <strong>{name}</strong>}
      {followed !== undefined && (
        <a
          className="ghost-mark"
          href={ghostsPage(followed.publicKey, author)}
          aria-label={`Who this ghost is: ${name ?? shortKey(author)}`}
          title="Who this ghost is"
        >
          <GhostIcon />
        </a>
      )}
    </span>
  );
}
