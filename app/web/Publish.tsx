import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { SEALED_NAME } from "../../src/image.ts";
import {
  AT_ONCE_NOTES,
  BECOMES,
  DISCARD_NOTE,
  DISCARD_UNSURE,
  INDEX_NOTE,
  PRIVATE_IMAGES_NOTE,
  PRIVATE_WARNING,
  type Section,
  sectionOf,
  type SectionState,
  SENT_NOTE,
} from "../../src/privacy.ts";
import type { Discarded, PublishState, Removable } from "../types.ts";
import { usePanelFocus } from "./focus.ts";
import { shortAddress } from "./names.ts";
import {
  useAtOnce,
  useConnectionsBusy,
  useDiscard,
  useFeedBusy,
  useProfilePublish,
  usePublishError,
  usePublishing,
  usePublishingContent,
  usePublishProfile,
  usePublishState,
  useRemove,
  useRemoveFile,
  useStatus,
} from "./queries.ts";
import { type Kind, SECTIONS, useStartPublish } from "./useStartPublish.ts";
import { AT_ONCE_MEANS, useWhenToPublish } from "./useWhenToPublish.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section as Part } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Tag } from "./ui/Tag.tsx";

/** The branch you are on, when it is not the default one. */
export function Branch({ name }: { name: string | undefined }) {
  if (!name) return null;
  return <Tag title="Publishes to this branch, and reads it from everyone who has it">branch {name}</Tag>;
}

/**
 * What is not published, and publishing it, alone or together with a fetch.
 * It is above what you read and write. Fetching alone is in `FetchBar`.
 */
export function PublishBar() {
  const { data: status } = useStatus();
  const { data: state, error } = usePublishState();
  const publishing = usePublishing();
  const publishingContent = usePublishingContent();
  const connectionsBusy = useConnectionsBusy();
  const atOnce = useAtOnce();
  const [removing, setRemoving] = useState<Removable>();
  const starting = useStartPublish();
  const chooseWhen = useWhenToPublish();
  // Each dialog closes the list, and what was pressed in it, so the focus goes back to what opens the list.
  const { opener } = usePanelFocus(removing !== undefined || starting.discarding);
  const pending =
    state !== undefined &&
    (state.changes.length + state.unpushed > 0 || state.moving?.behind === true || state.olderCopies === true);
  const stopped = state !== undefined && state.problems.length > 0;
  // Only while pressing one would do something. Published at once, something waits only after a publish that
  // did not work. Not while one runs, or the buttons would come and go with each thing the user does.
  const canPublish = pending && !stopped && !(atOnce && publishing);

  const start = (kind: Kind) => {
    if (state === undefined) return;
    // With no question it publishes now, and the button goes once that is done. A question gives the focus back itself.
    if (!starting.start(kind, state)) opener.current?.focus();
  };
  return (
    <div>
      <div className="sync-line">
        <Branch name={status?.branch} />
        {state !== undefined && (
          <span role="status">
            <button
              ref={opener}
              className={pending || stopped ? "summary waits" : "summary"}
              data-testid="publish-summary"
              popoverTarget="unpublished"
            >
              {stopped ? "Something stops a publish" : summary(state)} <span aria-hidden="true">▾</span>
            </button>
          </span>
        )}
        {canPublish && (
          <>
            <Button
              onClick={() => start("publish")}
              busy={publishingContent}
              waiting="Publishing…"
              disabled={publishing}
            >
              Publish
            </Button>
            <Act onClick={() => start("both")} busy={connectionsBusy || publishing}>
              Fetch and publish
            </Act>
          </>
        )}
        {/* The same choice as under "Settings". */}
        <Choice chosen={atOnce} onChange={chooseWhen.set} disabled={!atOnce && !chooseWhen.ready} means={AT_ONCE_MEANS}>
          Publish what you write at once
        </Choice>
      </div>
      <ErrorText error={error ?? chooseWhen.error} />
      {chooseWhen.asking !== undefined && (
        <ConfirmAtOnce state={chooseWhen.asking} onYes={chooseWhen.confirm} onClose={chooseWhen.cancel} />
      )}
      {atOnce && state !== undefined && <ContentWaits state={state} />}
      {state !== undefined && <ProfileWaits state={state} stays={opener} />}
      {state !== undefined && (
        <div id="unpublished" popover="auto" data-testid="unpublished">
          {!pending && !stopped && <Meta>There is nothing to publish.</Meta>}
          <Stopping state={state} onRemove={setRemoving} />
          {SECTIONS.map((s) => (
            <Unpublished key={s} section={s} state={sectionOf(state, s)} profile={hasProfile(state, s)} />
          ))}
          <DiscardAll state={state} disabled={publishing} onPress={() => starting.setDiscarding(true)} />
        </div>
      )}
      {/* Outside the list, which the browser hides when a dialog opens. */}
      {removing && <ConfirmRemove what={removing} onClose={() => setRemoving(undefined)} />}
      <PublishQuestion starting={starting} stays={opener} />
    </div>
  );
}

/**
 * The questions of `useStartPublish`: before a publish, and before all of it is
 * discarded instead. `stays` gets the focus after a yes: a button to publish
 * goes once there is nothing more.
 */
export function PublishQuestion(props: {
  starting: ReturnType<typeof useStartPublish>;
  stays: React.RefObject<HTMLElement | null>;
}) {
  const { starting, stays } = props;
  const { data: state } = usePublishState();
  const discard = useDiscard();
  const { asking, asks, discarding, setDiscarding } = starting;
  if (state === undefined) return null;
  return (
    <>
      {discarding && (
        <ConfirmDiscard
          state={state}
          onYes={() => {
            setDiscarding(false);
            discard.mutate(state.hash);
          }}
          onClose={() => setDiscarding(false)}
        />
      )}
      {asking && (
        <Confirm
          state={state}
          kind={asking.kind}
          always={asking.always}
          asked={SECTIONS.filter((s) => asks[s])}
          onYes={(stop) => {
            // The dialog gives the focus back to the button that opened it, which goes once this is published.
            flushSync(starting.close);
            stays.current?.focus();
            starting.yes(asking.kind, state, stop);
          }}
          onDiscard={() => {
            starting.close();
            setDiscarding(true);
          }}
          onClose={starting.close}
        />
      )}
    </>
  );
}

/** The one question of publishing at once. Yes is a yes to every publish after it, and to what waits now. */
export function ConfirmAtOnce(props: { state: PublishState; onYes: () => void; onClose: () => void }) {
  const { state, onYes, onClose } = props;
  return (
    <Dialog title="Publish at once?" onClose={onClose}>
      <Stopping state={state} />
      {SECTIONS.map((s) => (
        <Unpublished key={s} section={s} state={sectionOf(state, s)} profile={hasProfile(state, s)}>
          <Status kind="waits">{WARNINGS[s]}</Status>
        </Unpublished>
      ))}
      {state.changes.length > 0 && <Hint>{INDEX_NOTE}</Hint>}
      {AT_ONCE_NOTES.map((note) => (
        <p key={note}>{note}</p>
      ))}
      <Actions>
        {/* It has the focus, so a second Enter chooses nothing. */}
        <Act onClick={onClose} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </Act>
        <Button onClick={onYes} disabled={state.problems.length > 0}>
          Publish at once from now on
        </Button>
      </Actions>
    </Dialog>
  );
}

/**
 * Says that something is saved and was not published at once, and why. There
 * is no timer: the next thing the user does tries again, and so does "Publish".
 */
function ContentWaits({ state }: { state: PublishState }) {
  const publishing = usePublishing();
  const error = usePublishError();
  // A profile that waits alone has a notice of its own. After the page is loaded again there is no
  // error, and commits with the profile in them are then taken to have nothing else.
  const changed = state.changes.some((c) => !c.path.endsWith("/profile.txt"));
  const committed = state.unpushed > 0 && (!state.unpushedProfile || error !== null);
  const waits = !publishing && (changed || committed);
  return (
    <>
      <Notice kind="waits">{waits && "Saved, and not published yet."}</Notice>
      {waits && <ErrorText error={error} />}
    </>
  );
}

/** Says that the profile, which publishes itself, did not get through, and why, with a button to try again. That goes while it runs, and `stays` gets the focus. */
function ProfileWaits({ state, stays }: { state: PublishState; stays: React.RefObject<HTMLElement | null> }) {
  const publish = usePublishProfile();
  const { running, error } = useProfilePublish();
  // One that was refused is not committed. One with no error was not published for another reason, such as an upgrade.
  const refused = error !== null && state.changes.some((c) => c.path.endsWith("/profile.txt"));
  const waits = !running && (state.unpushedProfile || refused);
  return (
    <>
      <Notice kind="waits">{waits && "Your profile is saved, and not published yet."}</Notice>
      {waits && (
        <>
          <ErrorText error={error} />
          <Act
            onClick={() => {
              publish.mutate();
              stays.current?.focus();
            }}
          >
            Try again
          </Act>
        </>
      )}
    </>
  );
}

/** Whether commits that were not pushed have your profile, which is public. */
export const hasProfile = (state: PublishState, section: Section) => section === "public" && state.unpushedProfile;

const TITLES: Readonly<Record<Section, string>> = { public: "Public", private: "Private" };
/** What to know before something in each section is published. */
export const WARNINGS: Readonly<Record<Section, string>> = {
  public:
    "Publishing is permanent. Anyone can copy what you publish, and you cannot take those copies back. Removing " +
    "something later only changes what your own repository serves from then on.",
  private: `${PRIVATE_WARNING} ${PRIVATE_IMAGES_NOTE}`,
};

/**
 * Asks before publishing, with what will be published and the warnings in
 * view. Public and private are asked about apart, and published together: a
 * publish is one commit. A section the user is not asked about has one line,
 * so that nothing goes out unmentioned. It closes on yes, so the user can go
 * on while it runs.
 */
function Confirm(props: {
  state: PublishState;
  kind: Kind;
  /** Whether this opens whatever the user chose: a message was sent with Return, and more than that waits. */
  always: boolean;
  /** The sections whose question is on. */
  asked: readonly Section[];
  /** Called with the sections not to ask about again. */
  onYes: (stop: readonly Section[]) => void;
  /** Called when the user would rather discard all of it, which asks first. */
  onDiscard: () => void;
  onClose: () => void;
}) {
  const { state, kind, always, asked, onYes, onDiscard, onClose } = props;
  const [stop, setStop] = useState<readonly Section[]>([]);
  const both = kind === "both";
  return (
    <Dialog title={both ? "Fetch and publish" : "Publish"} onClose={onClose}>
      {always && (
        <p>
          More than the message you sent with Return waits, and a publish sends all of it. You are asked each time that
          happens.
        </p>
      )}
      <Stopping state={state} />
      {SECTIONS.map((s) => {
        const section = sectionOf(state, s);
        if (section.empty) return null;
        if (!always && !asked.includes(s)) {
          return <p key={s}>{alsoPublishes(s, section)}</p>;
        }
        return (
          <Unpublished key={s} section={s} state={section} profile={hasProfile(state, s)}>
            <Status kind="waits">{WARNINGS[s]}</Status>
            {/* Not where it is off already, and this opened all the same. */}
            {asked.includes(s) && (
              <Choice
                chosen={stop.includes(s)}
                onChange={(chosen) => setStop(chosen ? [...stop, s] : stop.filter((other) => other !== s))}
              >
                Don't show this again
              </Choice>
            )}
          </Unpublished>
        );
      })}
      {state.changes.length > 0 && <Hint>{INDEX_NOTE}</Hint>}
      <Goes state={state} />
      <DiscardAll state={state} onPress={onDiscard} />
      {stop.length > 0 && (
        <Hint>From then on "Publish" does not ask about it. You can turn this back on under "Settings".</Hint>
      )}
      <Actions>
        {/* It has the focus, so a second Enter publishes nothing. `showModal` looks for the attribute, which React's `autoFocus` does not set. */}
        <Act onClick={onClose} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </Act>
        <Button onClick={() => onYes(stop)}>{both ? "Fetch and publish now" : "Publish now"}</Button>
      </Actions>
    </Dialog>
  );
}

/** Where a publish goes. What is private can be opened by nobody else, so only with something public does it say that anyone can read it. */
function Goes({ state }: { state: PublishState }) {
  const { data: status } = useStatus();
  if (state.moving !== undefined) {
    return (
      <p>
        You are moving, so it goes to both places: <code>{state.moving.to}</code> and <code>{state.moving.from}</code>
      </p>
    );
  }
  if (status?.location === undefined) {
    // An SSH address that does not say where people read it.
    return status?.destination && <p>This goes out with {status.destination.publishesWith}.</p>;
  }
  const place = <code>{shortAddress(status.location)}</code>;
  return sectionOf(state, "public").empty ? (
    <p>This goes to {place}.</p>
  ) : (
    <p>This goes to {place}, where anyone can read it.</p>
  );
}

/** "Discard all", under a list of what is not published. Not there when there is nothing to discard. */
function DiscardAll(props: { state: PublishState; disabled?: boolean; onPress: () => void }) {
  if (props.state.discards.length === 0) return null;
  return (
    <Act disabled={props.disabled} onClick={props.onPress}>
      Discard all
    </Act>
  );
}

/**
 * Asks before everything that is not published is discarded, with what becomes
 * of each. Those that an earlier publish had are apart: that can have arrived.
 */
function ConfirmDiscard(props: { state: PublishState; onYes: () => void; onClose: () => void }) {
  const { discards } = props.state;
  const [sure, unsure] = [discards.filter((d) => !d.unsure), discards.filter((d) => d.unsure)];
  return (
    <Dialog title="Discard all changes?" onClose={props.onClose}>
      <Discards list={sure} />
      {unsure.length > 0 && (
        <>
          <p>{DISCARD_UNSURE} If it did not:</p>
          <Discards list={unsure} />
        </>
      )}
      <Status kind="waits">{DISCARD_NOTE}</Status>
      <Actions>
        {/* It has the focus, so a second Enter discards nothing. */}
        <Act onClick={props.onClose} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </Act>
        <Button danger onClick={props.onYes}>
          Discard all
        </Button>
      </Actions>
    </Dialog>
  );
}

/** A list of files, which scrolls by itself: there can be many. */
function Changes({ children }: { children: React.ReactNode }) {
  return (
    <div className="changes">
      <Rows>{children}</Rows>
    </div>
  );
}

/** What becomes of each file. */
function Discards({ list }: { list: readonly Discarded[] }) {
  if (list.length === 0) return null;
  return (
    <Changes>
      {list.map((d) => (
        <Row
          key={d.path}
          start={
            <>
              {d.what}: <Tag>{BECOMES[d.becomes]}</Tag>
            </>
          }
        >
          <Meta>{d.path}</Meta>
        </Row>
      ))}
    </Changes>
  );
}

/** One line for a section that the user is not asked about. */
function alsoPublishes(section: Section, { changes, unpushed }: SectionState): string {
  // A commit that was not pushed is all there is when nothing changed since.
  const n = changes.length > 0 ? changes.length : unpushed;
  return `Also publishes ${n} ${section} change${n === 1 ? "" : "s"}.`;
}

const UNREADABLE = {
  title: "Remove this file?",
  why: "This post, reply or reaction of yours cannot be read. That happens when it is cut short while it is saved, or when its file is changed by hand.",
  keep: "If you want to keep any of the text, copy it from the file first. It is in your content repository:",
};
/** What a file in `files/` that no post uses is called, and what to know before it goes. */
const UNUSED = {
  image: {
    title: "Remove this image?",
    why: "No post of yours uses this image. That happens when a post is cut short while it is saved.",
    keep: "If you want to keep the image, copy the file first. It is in your content repository:",
  },
  sealed: {
    title: "Remove this file?",
    why: "No post of yours uses this file. That happens when a private post is cut short while it is saved.",
    keep: "It is encrypted, and only the post that used it has the key, so a copy of it cannot be opened. It is in your content repository:",
  },
};

/**
 * Asks before a file that stops a publish is removed. It may hold something
 * the user wants, which only they can see, so it says where the file is.
 */
function ConfirmRemove({ what, onClose }: { what: Removable; onClose: () => void }) {
  const removeItem = useRemove();
  const removeFile = useRemoveFile();
  const image = what.kind === "image";
  // What is in a sealed file cannot be known, so nothing here calls it an image.
  const { title, why, keep } = image ? (SEALED_NAME.test(what.ref) ? UNUSED.sealed : UNUSED.image) : UNREADABLE;
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{why}</p>
      <p>{keep}</p>
      <p>
        <code>{what.path}</code>
      </p>
      {!image && <p>Other versions of it stay.</p>}
      <p>{SENT_NOTE[what.sent]}</p>
      <Actions>
        {/* It has the focus, so a second Enter removes nothing. */}
        <Act onClick={onClose} ref={(button) => button?.setAttribute("autofocus", "")}>
          Cancel
        </Act>
        <Button
          danger
          onClick={() => {
            (image ? removeFile : removeItem).mutate(what.ref);
            onClose();
          }}
        >
          Remove
        </Button>
      </Actions>
    </Dialog>
  );
}

/**
 * What stops a publish, or is worth knowing first, whichever section it is
 * about. With `onRemove`, a file that can be removed has a button for it.
 */
export function Stopping({ state, onRemove }: { state: PublishState; onRemove?: (what: Removable) => void }) {
  const busy = useFeedBusy();
  const list = useId();
  return (
    <>
      {state.problems.length > 0 && (
        <>
          <p>These stop a publish:</p>
          {state.problems.map((p, i) => {
            const what = state.removable.find((r) => r.problem === p);
            return (
              <Status
                key={p}
                kind="failed"
                action={
                  what &&
                  onRemove && (
                    <Act aria-describedby={`${list}-${i}`} disabled={busy} onClick={() => onRemove(what)}>
                      Remove
                    </Act>
                  )
                }
              >
                <span id={`${list}-${i}`}>{p}</span>
              </Status>
            );
          })}
        </>
      )}
      {state.warnings.map((w) => (
        <Status key={w} kind="waits">
          {w}
        </Status>
      ))}
    </>
  );
}

/** Each file in one section that is not published, then `children`. Nothing when the section is empty. */
export function Unpublished(props: {
  section: Section;
  state: SectionState;
  /** Whether a commit that was not pushed has your profile. */
  profile: boolean;
  children?: React.ReactNode;
}) {
  const { changes, unpushed, empty } = props.state;
  if (empty) return null;
  return (
    <Part label={TITLES[props.section]} aria-label={TITLES[props.section]}>
      {changes.length > 0 && (
        <Changes>
          {changes.map((c) => (
            <Row
              key={c.path}
              start={
                <>
                  <Tag>{c.kind}</Tag> {c.what}
                </>
              }
            >
              <Meta>{c.path}</Meta>
            </Row>
          ))}
        </Changes>
      )}
      {unpushed > 0 && (
        <p>
          {unpushed} commit{unpushed === 1 ? "" : "s"} not pushed yet.
        </p>
      )}
      {props.profile && <p>Your profile is in what was not pushed.</p>}
      {props.children}
    </Part>
  );
}

/** What is not published, in a few words. */
export function summary(state: PublishState): string {
  const n = state.changes.length;
  if (n > 0) return `${n} change${n === 1 ? "" : "s"} not published`;
  if (state.unpushed > 0) return `${state.unpushed} commit${state.unpushed === 1 ? "" : "s"} not pushed`;
  if (state.moving?.behind) return "Your old place is behind";
  if (state.olderCopies) return "Older copies of your site are still there";
  return "Everything is published";
}
