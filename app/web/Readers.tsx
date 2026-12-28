/** Choosing who can read a post, and saying who can read what is private. */
import { ONLY_YOU, PRIVATE_IMAGES_NOTE, PRIVATE_WARNING, readerNames } from "../../src/privacy.ts";
import type { PrivateView } from "../types.ts";
import type { Person } from "./usePeople.ts";
import { PAGES } from "./usePage.ts";
import type { Choice as Reader, useReaders } from "./useReaders.ts";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Status } from "./ui/Status.tsx";

const NOTES: Readonly<Record<NonNullable<Reader["note"]>, string>> = {
  "no-key": "Cannot be chosen yet: they have to sign their profile with a newer version of nntp2.",
  "one-way": "Does not have you as a connection, so they will not see it until they add you.",
};

interface Props {
  readers: ReturnType<typeof useReaders>;
  disabled?: boolean;
}

/** The choice between a public post or event and a private one, for a line of controls. */
export function ChooseReaders(props: {
  readers: Pick<Props["readers"], "isPrivate" | "setPrivate">;
  disabled?: boolean;
}) {
  const { readers, disabled = false } = props;
  const { isPrivate, setPrivate } = readers;
  return (
    <Choices legend="Who can read it" one line disabled={disabled}>
      <Choice chosen={!isPrivate} onChange={() => setPrivate(false)}>
        Public
      </Choice>
      <Choice chosen={isPrivate} onChange={() => setPrivate(true)}>
        Private
      </Choice>
    </Choices>
  );
}

/** Whom a private post is for, and what to know about one. Nothing for a public post. */
export function PrivateReaders({ readers, disabled = false }: Props) {
  const { isPrivate, choices, canAnswer, toggle } = readers;
  if (!isPrivate) return null;
  return (
    <>
      {choices.length > 0 && (
        <Choices legend="You, and the connections you choose" disabled={disabled}>
          {choices.map((c) => (
            <PersonBox
              key={c.publicKey}
              name={c.name}
              chosen={c.chosen}
              disabled={c.note === "no-key"}
              note={c.note && NOTES[c.note]}
              onToggle={() => toggle(c.publicKey)}
            />
          ))}
        </Choices>
      )}
      {!choices.some((c) => c.chosen) && <Hint>{ONLY_YOU}</Hint>}
      <Status kind="waits">
        {PRIVATE_WARNING} {PRIVATE_IMAGES_NOTE}
      </Status>
      {!canAnswer && <NoAnswers />}
    </>
  );
}

/** For someone whose own profile has no encryption key. */
export function NoAnswers() {
  return (
    <Status kind="waits">
      No one can answer you privately until you <a href={PAGES.profile}>sign your profile again</a>.
    </Status>
  );
}

/** Choosing the people of a new group or a private event. `none` is for someone with nobody to choose. */
export function ChoosePeople(props: {
  people: readonly Person[];
  toggle: (publicKey: string) => void;
  legend: string;
  none: string;
  disabled: boolean;
}) {
  const { people, toggle, legend, none, disabled } = props;
  if (people.length === 0) return <Hint>{none}</Hint>;
  return (
    <Choices legend={legend} disabled={disabled}>
      {people.map((p) => (
        <PersonBox
          key={p.publicKey}
          name={p.name}
          chosen={p.chosen}
          disabled={p.why !== undefined}
          note={p.why}
          onToggle={() => toggle(p.publicKey)}
        />
      ))}
    </Choices>
  );
}

/** A box to tick for one person, with what to know about choosing them under it. */
export function PersonBox(props: {
  name: string;
  chosen: boolean;
  disabled: boolean;
  note: string | undefined;
  onToggle: () => void;
}) {
  const { name, chosen, disabled, note, onToggle } = props;
  return (
    <Choice chosen={chosen} disabled={disabled} note={note} onChange={onToggle}>
      {name}
    </Choice>
  );
}

const SAME = {
  reply: "Your reply is private, for the same people.",
  edit: "It stays private, for the same people.",
  event: "It stays private, for the same people.",
  mark: "Your mark is private, for the same people.",
};

/** Beside a reply to something private, an edit of it or a trust mark on it. Nothing for what is public. */
export function SameReaders({ of, what }: { of: PrivateView | undefined; what: keyof typeof SAME }) {
  if (of === undefined) return null;
  return (
    <>
      <Hint>{SAME[what]}</Hint>
      {of.leftOut.length > 0 && (
        <Status kind="waits">
          {what === "event"
            ? "Everyone invited has to get a change, and you do not have the encryption key of everyone. Fetch first. Missing: "
            : "You do not have the encryption key of everyone, so this leaves out: "}
          {readerNames(of.leftOut)}.
        </Status>
      )}
    </>
  );
}
