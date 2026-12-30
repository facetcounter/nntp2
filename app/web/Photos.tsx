import { useRef, useState } from "react";
import { removedNote, SENT_NOTE } from "../../src/privacy.ts";
import { writtenTags } from "../../src/tags.ts";
import type { PhotoView } from "../types.ts";
import { moveFocus, thenToTop } from "./focus.ts";
import { everyVersion, sameItem } from "./itemKey.ts";
import { lastError } from "./lastError.ts";
import { connectionName } from "./names.ts";
import { useFeed, useFeedBusy, useReact, useRemove, useUnreact } from "./queries.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useOpened } from "./useOpened.ts";
import { PAGES, photosPage, useOpenItem } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Section } from "./ui/Section.tsx";
import { Time } from "./ui/Time.tsx";

/** What a card can do, and what the last of it has to say. */
function usePhotoActions() {
  const [notice, setNotice] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useFeedBusy();
  const [react, unreact, remove] = [useReact(), useUnreact(), useRemove()];
  return {
    busy,
    notice,
    heading,
    error: lastError([react, unreact, remove]),
    /** Gives the photo a heart, or takes the user's back. */
    heart: ({ item, hearts }: PhotoView) => {
      setNotice(undefined);
      const request = { ref: item.key, emoji: hearts.emoji };
      if (hearts.mine) unreact.mutate(request, { onSuccess: ({ sent }) => setNotice(removedNote(sent)) });
      else react.mutate(request);
    },
    /** Removes every version. `button` asked, and goes when the photo does. */
    remove: ({ item }: PhotoView, button: Element | null) => {
      setNotice(undefined);
      remove.mutate(everyVersion(item), {
        onSuccess: ({ sent }) => {
          setNotice(removedNote(sent));
          moveFocus(button, heading.current);
        },
      });
    },
  };
}

type PhotoActions = ReturnType<typeof usePhotoActions>;

/**
 * The photos of the user and their connections, the latest first, always. With
 * `tag`, only those that have it, and with connections chosen, only theirs: a
 * photo has to pass both. One that a link or a search opened shows whoever is
 * chosen.
 */
export function Photos({ filter, tag }: { filter: ConnectionFilter; tag: string | undefined }) {
  const { data: feed, error } = useFeed();
  const actions = usePhotoActions();
  const { people } = filter;
  const open = useOpenItem();
  const isOpen = (key: string) => open !== undefined && sameItem(key, open);
  const photos = (feed?.photos ?? []).filter(
    ({ item }) =>
      (tag === undefined || item.tags.includes(tag)) &&
      (people.size === 0 || people.has(item.author) || isOpen(item.key)),
  );
  const names = new Intl.ListFormat(undefined, { type: "disjunction" }).format([
    ...(filter.you ? ["you"] : []),
    ...filter.chosen.map(connectionName),
  ]);
  return (
    <Section label="Photo feed" heading={actions.heading}>
      <Notice>
        {tag !== undefined && (
          <>
            Photos tagged #{tag}. <Act href={PAGES.photos}>Show all</Act>
          </>
        )}
      </Notice>
      <Notice>
        {people.size > 0 && (
          <>
            Only photos by {names}. <Act onClick={thenToTop(filter.clear)}>Show everyone's</Act>
          </>
        )}
      </Notice>
      <ErrorText error={actions.error ?? error} />
      <Notice>{actions.notice}</Notice>
      {feed !== undefined && photos.length === 0 && (
        <Meta>
          {tag !== undefined
            ? "No photo you read has this tag."
            : people.size > 0
              ? "No photos from them yet."
              : "No photos yet."}
        </Meta>
      )}
      {photos.length > 0 && (
        <ul className="photos" data-testid="photos">
          {photos.map((photo) => (
            <Card key={everyVersion(photo.item)} photo={photo} actions={actions} />
          ))}
        </ul>
      )}
    </Section>
  );
}

/** One photo: who and when, the square picture, its heart, its caption, and "Remove" on your own. */
function Card({ photo, actions }: { photo: PhotoView; actions: PhotoActions }) {
  const { item, file, alt, caption, hearts } = photo;
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const { opened, spot } = useOpened<HTMLLIElement>(item.key);
  const author = item.name ?? "someone you have no name for";
  // Something to call it, for someone who cannot see it, when its author said nothing.
  // The caption stands in for an alt text that was not given.
  const said = alt !== "" ? alt : caption.trim();
  const described = said === "" ? `Photo by ${item.mine ? "you" : author}` : said;
  return (
    <li ref={spot} className="photo-card" data-testid="photo" tabIndex={-1} aria-current={opened ? "true" : undefined}>
      <Meta>
        {item.name !== undefined ? <strong>{item.name}</strong> : <PublicKey id={item.author} />} ·{" "}
        <Time at={item.created} />
      </Meta>
      {failed ? (
        <p className="photo-missing">[photo: {said === "" ? "no description" : said}]</p>
      ) : (
        <img
          src={`/api/file/get/${item.author}/${file}`}
          alt={described}
          width={1080}
          height={1080}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
      <Actions>
        <Act
          bare={hearts.count > 0}
          aria-pressed={hearts.mine}
          aria-label={heartLabel(hearts)}
          title={hearts.names.length > 0 ? hearts.names.join(", ") : undefined}
          busy={actions.busy}
          onClick={() => actions.heart(photo)}
        >
          {hearts.count === 0 ? "♡ Heart" : `${hearts.emoji}${hearts.count}`}
        </Act>
        {item.mine && (
          <Act ref={removeButton} onClick={() => setAsking(true)}>
            Remove
          </Act>
        )}
      </Actions>
      {caption !== "" && <Caption text={caption} tags={item.tags} />}
      {asking && (
        <Dialog title="Remove this photo?" onClose={() => setAsking(false)}>
          <p>Remove this from your repository?</p>
          <p>{SENT_NOTE[item.sent ?? "maybe"]}</p>
          <Actions>
            <Act onClick={() => setAsking(false)}>Cancel</Act>
            <Button
              danger
              disabled={actions.busy}
              onClick={() => {
                setAsking(false);
                actions.remove(photo, removeButton.current);
              }}
            >
              Remove
            </Button>
          </Actions>
        </Dialog>
      )}
    </li>
  );
}

/** What the heart is called: what it shows, then who. With none it is "Heart". */
function heartLabel({ emoji, count, names }: PhotoView["hearts"]): string {
  if (count === 0) return "Heart";
  const shown = `${emoji} ${count}`;
  return names.length === 0 ? shown : `${shown}, ${new Intl.ListFormat().format(names)}`;
}

/**
 * A caption, as the text it is and never as Markdown. A `#word` in it is a
 * link to the photos with that tag when the photo has the tag.
 */
function Caption({ text, tags }: { text: string; tags: readonly string[] }) {
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const { tag, start, end } of writtenTags(text)) {
    if (!tags.includes(tag)) continue;
    parts.push(
      text.slice(from, start),
      <a key={start} href={photosPage(tag)}>
        {text.slice(start, end)}
      </a>,
    );
    from = end;
  }
  parts.push(text.slice(from));
  return <p className="photo-caption">{parts}</p>;
}
