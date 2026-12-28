import { useState } from "react";
import { PRIVATE_WARNING } from "../../src/privacy.ts";
import { WhatItDoes } from "./Compose.tsx";
import { usePanelFocus } from "./focus.ts";
import { PersonBox } from "./Readers.tsx";
import { LEAST, MOST_OPTIONS, useStartVote } from "./useStartVote.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** "Start a vote", and the form it opens: the question, the options, who may vote and when it ends. */
export function StartVote() {
  const [open, setOpen] = useState(false);
  const { opener, box } = usePanelFocus<HTMLHeadingElement>(open);
  const v = useStartVote();
  if (!open) {
    return (
      <Actions>
        <Act ref={opener} onClick={() => setOpen(true)}>
          Start a vote
        </Act>
      </Actions>
    );
  }
  return (
    <Section label="Start a vote" heading={box}>
      <form
        className="compose"
        data-testid="start-vote"
        aria-busy={v.saving}
        onSubmit={(e) => {
          e.preventDefault();
          v.send(() => setOpen(false));
        }}
      >
        <Field label="Question">
          {(control) => (
            <input
              {...control}
              value={v.title}
              onChange={(e) => v.setTitle(e.target.value)}
              readOnly={v.saving}
              required
            />
          )}
        </Field>
        <Field label="More about it (optional)">
          {(control) => (
            <textarea
              {...control}
              value={v.text}
              onChange={(e) => v.setText(e.target.value)}
              readOnly={v.saving}
              rows={2}
            />
          )}
        </Field>
        <Choices legend={`Options, from ${LEAST} to ${MOST_OPTIONS}. Anyone can also abstain.`} disabled={v.saving}>
          {v.options.map((o, i) => (
            <div key={i} className="option">
              <input aria-label={`Option ${i + 1}`} value={o} onChange={(e) => v.setOption(i, e.target.value)} />
              {v.options.length > LEAST && <Act onClick={() => v.removeOption(i)}>Remove option {i + 1}</Act>}
            </div>
          ))}
          {v.options.length < MOST_OPTIONS && <Act onClick={v.addOption}>Add an option</Act>}
        </Choices>
        <Choices legend="Who may vote. Only connections who added you can." disabled={v.saving}>
          <Choice chosen={!v.notVoting} onChange={(chosen) => v.setNotVoting(!chosen)}>
            You
          </Choice>
          {v.voters.map((p) => (
            <PersonBox
              key={p.publicKey}
              name={p.name}
              chosen={p.chosen}
              disabled={p.why !== undefined}
              note={p.why}
              onToggle={() => v.toggle(p.publicKey)}
            />
          ))}
        </Choices>
        <Field label="Voting closes">
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              value={v.closes}
              onChange={(e) => v.setCloses(e.target.value)}
              readOnly={v.saving}
              required
            />
          )}
        </Field>
        <Choices legend="Who can read it" one disabled={v.saving}>
          <Choice chosen={!v.isPrivate} onChange={() => v.setPrivate(false)}>
            Everyone
          </Choice>
          <Choice chosen={v.isPrivate} onChange={() => v.setPrivate(true)}>
            Only the voters
          </Choice>
        </Choices>
        <details>
          <summary>More</summary>
          <Field label="How many must vote">
            {(control) => (
              <input
                {...control}
                type="number"
                min={1}
                max={v.count}
                value={v.quorum}
                onChange={(e) => v.setQuorum(e.target.value)}
                placeholder={String(Math.ceil(v.count / 2))}
                readOnly={v.saving}
              />
            )}
          </Field>
          <Field label="The share in percent that an option needs of the votes that are not abstentions, to win: more than">
            {(control) => (
              <input
                {...control}
                type="number"
                min={50}
                max={99}
                value={v.pass}
                onChange={(e) => v.setPass(e.target.value)}
                placeholder="50"
                readOnly={v.saving}
              />
            )}
          </Field>
          <Choices legend="Nothing is decided unless these vote" disabled={v.saving}>
            {v.voters
              .filter((p) => p.chosen)
              .map((p) => (
                <Choice key={p.publicKey} chosen={p.required} onChange={() => v.toggleRequired(p.publicKey)}>
                  {p.name}
                </Choice>
              ))}
          </Choices>
        </details>
        {v.isPrivate && <Status kind="waits">{PRIVATE_WARNING}</Status>}
        <Hint>
          A vote cannot be edited, so that nobody votes on something else than they meant. You can remove it, and start
          another.
        </Hint>
        <ErrorText error={v.error} />
        <Actions>
          <Button type="submit" busy={v.saving} waiting="Saving…" disabled={!v.canSend}>
            Start the vote
          </Button>
          <Act disabled={v.saving} onClick={() => setOpen(false)}>
            Cancel
          </Act>
          <WhatItDoes />
        </Actions>
      </form>
    </Section>
  );
}
