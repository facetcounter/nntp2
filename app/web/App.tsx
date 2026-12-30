import { useEffect, useLayoutEffect, useRef } from "react";
import { startCommand } from "../../src/shell.ts";
import type { Status } from "../types.ts";
import { ConnectionsBar } from "./Connections.tsx";
import { ConnectionsPage } from "./ConnectionsPage.tsx";
import { Compose } from "./Compose.tsx";
import { StartVote } from "./StartVote.tsx";
import { Events } from "./Events.tsx";
import { Feed } from "./Feed.tsx";
import { GhostPage } from "./GhostPage.tsx";
import { content, moveFocus } from "./focus.ts";
import { MemoryQuestion } from "./MemoryQuestion.tsx";
import { Messages } from "./Messages.tsx";
import { Offers } from "./Offers.tsx";
import { Operations } from "./Operations.tsx";
import { Photos } from "./Photos.tsx";
import { PostEvent } from "./PostEvent.tsx";
import { PostOffer } from "./PostOffer.tsx";
import { PostPhoto } from "./PostPhoto.tsx";
import { Preferences } from "./Preferences.tsx";
import { UnusedBuckets } from "./ConnectPlace.tsx";
import { Profile, Setup } from "./Profile.tsx";
import { Branch, PublishBar } from "./Publish.tsx";
import { PullToFetch } from "./PullToFetch.tsx";
import { useFeed, useGroups, useServer, useStatus } from "./queries.ts";
import { SearchBox, SearchPage } from "./Search.tsx";
import { Tabs } from "./Tabs.tsx";
import { TagPage } from "./TagPage.tsx";
import { TagsPage } from "./TagsPage.tsx";
import { Update } from "./Update.tsx";
import { useAlerts } from "./useAlerts.ts";
import { useConnectionFilter } from "./useConnectionFilter.ts";
import {
  PAGES,
  useEventTag,
  useGhostsPage,
  useOffersShown,
  useOpenTag,
  usePhotoTag,
  useSearchWords,
} from "./usePage.ts";
import { type Place, usePlace } from "./usePlace.ts";
import { useHeight } from "./useHeight.ts";
import { useSeen } from "./useMarks.ts";
import { useKeepInStep } from "./useStored.ts";
import { useTabTitle } from "./useTabTitle.ts";
import { useTheme } from "./useTheme.ts";
import { useVisited } from "./useVisited.ts";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Section } from "./ui/Section.tsx";

/** The gear that opens "Settings". The link names it, so this is hidden from a screen reader. */
function GearIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <circle cx="8" cy="8" r="3.6" />
      <path d="M8 1v2.4M8 12.6V15M1 8h2.4M12.6 8H15M3.05 3.05l1.7 1.7M11.25 11.25l1.7 1.7M3.05 12.95l1.7-1.7M11.25 4.75l1.7-1.7" />
    </svg>
  );
}

export function App() {
  const { data: status, error } = useStatus();
  const ready = status?.stage === "ready";
  const place = usePlace(ready);
  const { page } = place;
  const tag = useOpenTag();
  const photoTag = usePhotoTag();
  const offered = useOffersShown();
  const eventTag = useEventTag();
  useTheme();
  useKeepInStep();
  // Nothing but the setup steps and the preferences works before the steps are done.
  useEffect(() => {
    if (status !== undefined && !ready && page === "feed") location.replace(PAGES.profile);
  }, [status, ready, page]);
  // A step that is done takes its button out of the page, and a page that closes
  // takes the link that closed it. What shows next gets the focus.
  const shown = status && [status.stage, page, tag, photoTag, offered.kind, offered.tag, eventTag].join(" ");
  const was = useRef(shown);
  useLayoutEffect(() => {
    // Not when the page first opens: the focus then starts at its top.
    // The link that was pressed can be on a page that is hidden now, as one to a tag is.
    if (was.current !== undefined && was.current !== shown) {
      moveFocus(document.activeElement?.closest("main[hidden]") ?? null, content());
    }
    was.current = shown;
  }, [shown]);

  return (
    <>
      {/* Not a link: the part of the address after the `#` names the page. */}
      <button className="skip" onClick={() => content()?.focus()}>
        Skip to the content
      </button>
      <div className="top" ref={useHeight("--header")}>
        <header>
          <h1>
            <a className="wordmark" href={PAGES.feed}>
              nntp2
            </a>
          </h1>
          {ready && <SearchBox />}
          {ready && (
            <a href={PAGES.tags} aria-current={page === "tags" ? "page" : undefined}>
              Tags
            </a>
          )}
          <div className="yours">
            {ready && (
              <a href={PAGES.profile} aria-current={page === "profile" ? "page" : undefined}>
                {status.profile!.handle ?? "(no handle)"} <PublicKey id={status.profile!.publicKey} />
              </a>
            )}
            <a
              className="settings"
              href={PAGES.preferences}
              aria-label="Settings"
              title="Settings"
              aria-current={page === "preferences" ? "page" : undefined}
            >
              <GearIcon />
            </a>
          </div>
        </header>
        <Stale />
      </div>
      <MemoryQuestion />
      {ready ? (
        <Ready status={status} error={error} place={place} />
      ) : (
        <main className="setup" tabIndex={-1}>
          <ErrorText error={error} />
          <UnusedBuckets />
          {page === "preferences" && <Preferences ready={false} />}
          {status !== undefined ? (
            // Hidden and not taken out, so that what was typed is still there after a look at the settings.
            <div hidden={page === "preferences"}>
              <Setup status={status} />
            </div>
          ) : (
            page !== "preferences" && error === null && <Meta>Working out who you are…</Meta>
          )}
          <Branch name={status?.branch} />
          {/* Also under an error: an update may be what puts it right. */}
          {(status !== undefined || error !== null) && <Update />}
        </main>
      )}
    </>
  );
}

/** The page of an item that nothing here has. */
function NotHere() {
  const { data: feed, error } = useFeed();
  const { data: messages, error: noGroups } = useGroups();
  return (
    <Section label="Item">
      <ErrorText error={error ?? noGroups} />
      {feed !== undefined && messages !== undefined && (
        <Meta>This is not here. It may be removed, not fetched yet, or from someone you have no connection to.</Meta>
      )}
    </Section>
  );
}

/** Says to start the app again when its code changed under it: the page and the server may no longer agree. */
function Stale() {
  const { data: server } = useServer();
  const { data: status } = useStatus();
  return (
    <Notice kind="waits">
      {server?.stale && (
        <>
          The code of nntp2 has changed since this app started. Stop the app in its terminal, and run{" "}
          <code>{startCommand(status?.shell ?? "sh")}</code> there.
        </>
      )}
    </Notice>
  );
}

/** The pages that show only what the chosen connections are part of. */
const FILTERED: readonly Place["page"][] = ["feed", "votes", "photos", "offers", "events", "search"];

/** Your connections at the side, and beside them your posts, votes, messages, photos, offers or events, or one of the other pages. */
function Ready({ status, error, place }: { status: Status; error: Error | null; place: Place }) {
  const { page, group } = place;
  useSeen(page);
  useTabTitle(page);
  useAlerts();
  const ghosts = useGhostsPage();
  const words = useSearchWords();
  const tag = useOpenTag();
  const tagsOpened = useVisited(tag);
  const messagesOpened = useVisited(page === "messages" ? page : undefined).length > 0;
  const connectionsOpened = useVisited(page === "connections" ? page : undefined).length > 0;
  const photosOpened = useVisited(page === "photos" ? page : undefined).length > 0;
  const offersOpened = useVisited(page === "offers" ? page : undefined).length > 0;
  const eventsOpened = useVisited(page === "events" ? page : undefined).length > 0;
  const photoTag = usePhotoTag();
  const offered = useOffersShown();
  const eventTag = useEventTag();
  const filter = useConnectionFilter();
  const toggle = (publicKey: string) => {
    filter.toggle(publicKey);
    // Choosing someone is asking to see what they are part of: the votes, the photos, the offers, the events or the
    // results when those show, and the posts from anywhere else.
    if (!FILTERED.includes(page)) location.hash = PAGES.feed;
  };
  return (
    <div className="layout">
      <PullToFetch />
      <div className="side">
        <ConnectionsBar filter={{ ...filter, toggle }} />
        <div className="foot">
          <Operations />
          <Update />
        </div>
      </div>
      <div className="column">
        <div className="bar" ref={useHeight("--bar")}>
          <PublishBar />
          <Tabs page={page} />
        </div>
        {/* Hidden and not taken out, so that a post being written is still there after a look at another page. */}
        <main hidden={page !== "feed"} tabIndex={-1}>
          <ErrorText error={error} />
          {/* A new post shows at once, also when the connections chosen have no part in it. */}
          <Compose onPosted={filter.clear} />
          <Feed filter={filter} kind="posts" />
        </main>
        {/* Hidden for the same reason: a vote being written, or a reply under one. */}
        <main hidden={page !== "votes"} tabIndex={-1}>
          <ErrorText error={error} />
          <StartVote />
          <Feed filter={filter} kind="votes" />
        </main>
        {/* Drawn only once it is asked for, and then hidden and not taken out, for the same reason. */}
        {messagesOpened && (
          <main hidden={page !== "messages"} tabIndex={-1}>
            <ErrorText error={error} />
            <Messages open={group} shown={page === "messages"} />
          </main>
        )}
        {/* Hidden once it was open, for the same reason: a photo being made. It has colours of its own, in every theme. */}
        {photosOpened && (
          <main className="photos-page" hidden={page !== "photos"} tabIndex={-1}>
            <ErrorText error={error} />
            <PostPhoto />
            <Photos filter={filter} tag={photoTag} />
          </main>
        )}
        {/* Hidden once it was open, for the same reason: an offer being written, or a reply under one. */}
        {offersOpened && (
          <main hidden={page !== "offers"} tabIndex={-1}>
            <ErrorText error={error} />
            <PostOffer onPosted={filter.clear} />
            <Offers filter={filter} only={offered} />
          </main>
        )}
        {/* Hidden once it was open, for the same reason: an event being written, or a reply under one. */}
        {eventsOpened && (
          <main hidden={page !== "events"} tabIndex={-1}>
            <ErrorText error={error} />
            <PostEvent onPosted={filter.clear} />
            <Events filter={filter} tag={eventTag} />
          </main>
        )}
        {/* Hidden once it was open, for the same reason, and so that "Test all" goes on. */}
        {connectionsOpened && (
          <main hidden={page !== "connections"} tabIndex={-1}>
            <ErrorText error={error} />
            <ConnectionsPage />
          </main>
        )}
        {/* One for each tag that was open, hidden for the same reason: a reply under a thread there. */}
        {tagsOpened.map((opened) => (
          <main key={opened} hidden={opened !== tag} tabIndex={-1}>
            <ErrorText error={error} />
            <TagPage tag={opened} />
          </main>
        ))}
        {page === "tags" && (
          <main tabIndex={-1}>
            <ErrorText error={error} />
            <TagsPage />
          </main>
        )}
        {words !== undefined && (
          <main tabIndex={-1}>
            <ErrorText error={error} />
            <SearchPage words={words} filter={filter} />
          </main>
        )}
        {page === "item" && (
          <main tabIndex={-1}>
            <ErrorText error={error} />
            <NotHere />
          </main>
        )}
        {ghosts !== undefined && (
          <main tabIndex={-1}>
            <ErrorText error={error} />
            <GhostPage key={ghosts.connection} connection={ghosts.connection} ghost={ghosts.ghost} />
          </main>
        )}
        {page === "profile" && (
          <main tabIndex={-1}>
            <ErrorText error={error} />
            <Profile status={status} />
          </main>
        )}
        {page === "preferences" && (
          <main tabIndex={-1}>
            <ErrorText error={error} />
            <Preferences ready />
          </main>
        )}
      </div>
    </div>
  );
}
