/** Choosing who can read a post, and saying who can read what is private. */
import { useId } from "react";
import { ONLY_YOU, PRIVATE_WARNING, readerNames } from "../../src/privacy.ts";
import type { PrivateView } from "../types.ts";
import { PAGES } from "./usePage.ts";
import type { Choice, useReaders } from "./useReaders.ts";

const NOTES: Readonly<Record<NonNullable<Choice["note"]>, string>> = {
  "no-key": "Cannot be chosen yet: they have to sign their profile with a newer version of nntp2.",
  "one-way": "Does not have you as a connection, so they will not see it until they add you.",
};

/** The choice between a public post and a private one, and whom a private one is for. */
export function ChooseReaders({
  readers,
  disabled = false,
}: {
  readers: ReturnType<typeof useReaders>;
  disabled?: boolean;
}) {
  const { isPrivate, setPrivate, choices, canAnswer, toggle } = readers;
  const name = useId();
  return (
    <div className="readers">
      <fieldset disabled={disabled}>
        <legend className="small">Who can read it</legend>
        <label className="check small">
          <input type="radio" name={name} checked={!isPrivate} onChange={() => setPrivate(false)} />
          Public
        </label>
        <label className="check small">
          <input type="radio" name={name} checked={isPrivate} onChange={() => setPrivate(true)} />
          Private
        </label>
      </fieldset>
      {isPrivate && (
        <>
          {choices.length > 0 && (
            <fieldset disabled={disabled}>
              <legend className="small">You, and the connections you choose</legend>
              {choices.map((c) => (
                <Connection key={c.publicKey} choice={c} onToggle={() => toggle(c.publicKey)} />
              ))}
            </fieldset>
          )}
          {!choices.some((c) => c.chosen) && <p className="small">{ONLY_YOU}</p>}
          <p className="warning small">{PRIVATE_WARNING}</p>
          {!canAnswer && (
            <p className="small">
              No one can answer you privately until you <a href={PAGES.profile}>sign your profile again</a>.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Connection({ choice, onToggle }: { choice: Choice; onToggle: () => void }) {
  const { name, chosen, note } = choice;
  const about = useId();
  return (
    <div>
      <label className="check small">
        <input
          type="checkbox"
          checked={chosen}
          disabled={note === "no-key"}
          onChange={onToggle}
          aria-describedby={note === undefined ? undefined : about}
        />
        {name}
      </label>
      {note !== undefined && (
        <p id={about} className="muted small">
          {NOTES[note]}
        </p>
      )}
    </div>
  );
}

/** Beside the box for a reply to something private, or an edit of it. Nothing for what is public. */
export function SameReaders({ of, what }: { of: PrivateView | undefined; what: "reply" | "edit" }) {
  if (of === undefined) return null;
  return (
    <>
      <p className="muted small">
        {what === "reply" ? "Your reply is private, for the same people." : "It stays private, for the same people."}
      </p>
      {of.leftOut.length > 0 && (
        <p className="warning small">
          You do not have the encryption key of everyone, so this leaves out: {readerNames(of.leftOut)}.
        </p>
      )}
    </>
  );
}
