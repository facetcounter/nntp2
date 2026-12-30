/** The ghost beside a name. See "Ghosts" in the app skill. */
import { useId, useRef, useState } from "react";
import type { FollowerView, ItemView } from "../types.ts";
import { shortKey } from "./names.ts";
import { useGhostMark, useGhosts } from "./queries.ts";
import { ghostsPage } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";

/** A ghost in the colour of the text around it. A screen reader does not read it: whatever it is in has a name. */
function GhostIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      <path d="M8 1a5 5 0 0 0-5 5v9l1.7-1.5L6.3 15 8 13.5 9.7 15l1.6-1.5L13 15V6a5 5 0 0 0-5-5ZM6 5.2a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Zm4 0a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z" />
    </svg>
  );
}

/** What the ghost beside a connection's name says. `latest` is how many people they answered in the last fetch that brought something from them. */
export function ghostMarkLabel(who: string, latest: number): string {
  if (latest === 0) return `${who} answers people you do not follow`;
  return `${who} answered ${latest === 1 ? "1 person" : `${latest} people`} you do not follow in the last fetch that brought something`;
}

/** How many ghosts the list under a ghost shows. The page has them all. */
export const LISTED = 4;

/**
 * Beside the name of a connection who answers people you do not follow, in the
 * left column: a ghost with how many of them they answered in the last fetch that brought something, if any.
 * It opens a list of the first few of those people, under a link to all of them.
 */
export function GhostMark({ publicKey, name }: { publicKey: string; name: string | undefined }) {
  const latest = useGhostMark(publicKey);
  const id = useId();
  // Their ghosts are read only once the list is open: most are never looked at.
  const [open, setOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  if (latest === undefined) return null;
  const who = name ?? shortKey(publicKey);
  const label = ghostMarkLabel(who, latest);
  return (
    <>
      <button className="ghost-mark" popoverTarget={id} aria-label={label} title={label}>
        <GhostIcon />
        {latest > 0 && <span aria-hidden="true">{latest}</span>}
      </button>
      <div id={id} popover="auto" className="ghost-list" ref={list} onToggle={(e) => setOpen(e.newState === "open")}>
        {open && <GhostList connection={publicKey} onGo={() => list.current?.hidePopover()} />}
      </div>
    </>
  );
}

/**
 * The names are the connection's own for them, with no word of whose they
 * are: the list hangs from the connection's name. `onGo` closes the list: a
 * link leads to another page, and the list would stay over it.
 */
function GhostList({ connection, onGo }: { connection: string; onGo: () => void }) {
  const { data, error } = useGhosts(connection);
  return (
    <>
      <Act href={ghostsPage(connection)} onClick={onGo}>
        All ghosts
      </Act>
      <ErrorText error={error} />
      <ul>
        {data?.ghosts.slice(0, LISTED).map((g) => (
          <li key={g.publicKey}>
            <a href={ghostsPage(connection, g.publicKey)} onClick={onGo}>
              {g.line?.handle ?? g.line?.alias ?? <PublicKey id={g.publicKey} />}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A name that a connection has for a ghost, which is always said to be that connection's. Undefined with none. */
export function nameOfGhost(followed: FollowerView | undefined): string | undefined {
  const name = followed?.handle ?? followed?.alias;
  return name === undefined ? undefined : `${name}, as ${followerName(followed!)} follows them`;
}

export const followerName = ({ name, publicKey }: FollowerView): string => name ?? shortKey(publicKey);

/**
 * Who wrote an item found in a ghost's repository, or a missing reply of
 * theirs. "Add…" after the name leads to what is known about them, where they
 * can be added. The name is not a link: it is someone else's word for them.
 */
export function GhostAuthor({ item: { author, followed } }: { item: Pick<ItemView, "author" | "followed"> }) {
  const name = nameOfGhost(followed);
  const shown = name === undefined ? <PublicKey id={author} /> : <strong>{name}</strong>;
  return (
    <span className="author">
      <span className="unseen">ghost </span>
      {shown}
      {followed !== undefined && (
        <>
          {" "}
          <Act href={ghostsPage(followed.publicKey, author)} aria-label={`Add connection: ${name ?? shortKey(author)}`}>
            Add…
          </Act>
        </>
      )}
    </span>
  );
}
