/** A link to an item in the words of another, and the card of the item that a link alone in its paragraph shows. */
import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { titleChange } from "../../src/privacy.ts";
import type { FoundItem, LinkedItem, LinkView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { Author } from "./Author.tsx";
import { moveFocus } from "./focus.ts";
import { GhostAuthor } from "./Ghost.tsx";
import { shortKey } from "./names.ts";
import { useFindItem } from "./queries.ts";
import { useAskFirst } from "./useAskFirst.ts";
import { itemPage } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Time } from "./ui/Time.tsx";

/** What each link in the text around it names, by `<public key>/<contentid>`. */
export const LinkedItems = createContext<ReadonlyMap<string, LinkView>>(new Map());

/** A link among other words, with the words that the author gave it. It leads nowhere when there is nothing to open. */
export function ItemLink({ to, children }: { to: string; children?: React.ReactNode }) {
  const link = useContext(LinkedItems).get(to);
  if (link?.item !== undefined && !link.item.foundOnly) return <a href={itemPage(to)}>{children}</a>;
  return (
    <span>
      {children} {link?.private ? "(private)" : "(not here)"}
    </span>
  );
}

/** The card of one item. `children` is the link that it stands for. It shows text alone, and so no card in it. */
export function ItemCard({ to, children }: { to: string; children?: React.ReactNode }) {
  const known = useContext(LinkedItems).get(to)!;
  const find = useFindItem();
  // The posts of a ghost are not in the feed, so there only the answer says what was found.
  const link = known.missing !== undefined && find.data !== undefined ? find.data.link : known;
  const spot = useRef<HTMLDivElement>(null);
  const found = find.isSuccess && link.missing === undefined;
  useLayoutEffect(() => {
    // The button is gone, and what it brought is here.
    if (found) moveFocus(null, spot.current);
  }, [found]);
  return (
    <div
      className={link.item?.ghost ? "item-card by-ghost" : "item-card"}
      data-testid="item-card"
      ref={spot}
      tabIndex={-1}
    >
      {link.item !== undefined ? (
        <Here link={link} item={link.item}>
          {children}
        </Here>
      ) : link.private ? (
        <Meta>
          A private item by <Author name={link.name} publicKey={link.author} />
        </Meta>
      ) : (
        <Missing link={link} find={find} />
      )}
      <Notice>{find.data && result(find.data)}</Notice>
    </div>
  );
}

const WRITTEN = {
  post: "A post by",
  reply: "A reply by",
  vote: "A vote by",
  offer: "An offer by",
  event: "An event by",
  message: "A message by",
} as const;

function Here({ link, item, children }: { link: LinkView; item: LinkedItem; children: React.ReactNode }) {
  // A card with neither a title nor text, as of an image alone, has the words of the link.
  const { start } = item;
  const words = item.groupTitle ? titleChange(start!, link.name ?? shortKey(link.author), false) : start;
  const title = item.title === undefined ? (words ?? children) : <strong>{item.title}</strong>;
  return (
    <>
      <Meta>
        {WRITTEN[item.kind]}{" "}
        {item.ghost ? (
          <GhostAuthor item={{ author: link.author, ...item }} />
        ) : (
          <Author name={link.name} publicKey={link.author} />
        )}{" "}
        ·{" "}
        {link.private && (
          <>
            <strong>Private</strong> ·{" "}
          </>
        )}
        <Time at={item.created} />
      </Meta>
      {item.foundOnly ? (
        <p>{title}</p>
      ) : (
        <a className="opens" href={itemPage(link.ref)}>
          {title}
        </a>
      )}
      {item.title !== undefined && start !== undefined && <p>{start}</p>}
    </>
  );
}

/** What fetching an item came to, in words. */
const result = ({ link }: FoundItem): string | undefined =>
  link.item !== undefined
    ? "The item was found."
    : link.private
      ? "The item was found, and is private."
      : link.missing?.problem;

function Missing({ link, find }: { link: LinkView; find: ReturnType<typeof useFindItem> }) {
  const { located, problem } = link.missing!;
  const told = useAskFirst("fetching", () => find.mutate(link.ref));
  return (
    <>
      <Meta>
        {link.name === undefined ? (
          <>
            An item by someone you do not read, <PublicKey id={link.author} />
          </>
        ) : (
          <>
            A post by <strong>{link.name}</strong> that is not here
          </>
        )}
      </Meta>
      {located ? (
        <Actions>
          <Act
            busy={find.isPending}
            waiting="Fetching…"
            aria-label={find.isPending ? undefined : `Try to fetch: the item by ${link.name ?? shortKey(link.author)}`}
            onClick={told.start}
          >
            Try to fetch
          </Act>
        </Actions>
      ) : (
        <Hint>None of your connections says where they publish.</Hint>
      )}
      {/* The result of the last press is read out instead. */}
      {problem !== undefined && find.data === undefined && <Hint>{problem}</Hint>}
      <AskFirst title="Fetch this item?" yes="Fetch" asked={told}>
        <p>
          {link.name === undefined
            ? "Fetching reads this from the repository of someone you do not read."
            : `Fetching reads this from the repository of ${link.name}.`}{" "}
          Their host can see that someone at your address asked for it. Nothing is kept.
        </p>
      </AskFirst>
    </>
  );
}
