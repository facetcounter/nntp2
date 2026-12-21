import { useState } from "react";
import { PRIVATE_WARNING } from "../../src/privacy.ts";
import { usePanelFocus } from "./focus.ts";
import { useAtOnce } from "./queries.ts";
import { PersonBox } from "./Readers.tsx";
import { LEAST, MOST_OPTIONS, useStartVote } from "./useStartVote.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

/** "Start a vote", and the form it opens: the question, the options, who may vote and when it ends. */
export function StartVote() {
  const [open, setOpen] = useState(false);
  const { opener, box } = usePanelFocus<HTMLHeadingElement>(open);
  const atOnce = useAtOnce();
  const v = useStartVote();
  if (!open) {
    return (
      <div className="row">
        <button ref={opener} className="secondary" onClick={() => setOpen(true)}>
          Start a vote
        </button>
      </div>
    );
  }
  return (
    <form
      className="card compose readers"
      data-testid="start-vote"
      aria-busy={v.saving}
      onSubmit={(e) => {
        e.preventDefault();
        v.send(() => setOpen(false));
      }}
    >
      <h2 ref={box} tabIndex={-1}>
        Start a vote
      </h2>
      <label>
        Question
        <input value={v.title} onChange={(e) => v.setTitle(e.target.value)} readOnly={v.saving} required />
      </label>
      <label>
        More about it (optional)
        <textarea value={v.text} onChange={(e) => v.setText(e.target.value)} readOnly={v.saving} rows={2} />
      </label>
      <fieldset disabled={v.saving}>
        <legend className="small">
          Options, from {LEAST} to {MOST_OPTIONS}. Anyone can also abstain.
        </legend>
        {v.options.map((o, i) => (
          <div key={i} className="row">
            <input aria-label={`Option ${i + 1}`} value={o} onChange={(e) => v.setOption(i, e.target.value)} />
            {v.options.length > LEAST && (
              <button type="button" className="link small" onClick={() => v.removeOption(i)}>
                Remove option {i + 1}
              </button>
            )}
          </div>
        ))}
        {v.options.length < MOST_OPTIONS && (
          <button type="button" className="link small" onClick={v.addOption}>
            Add an option
          </button>
        )}
      </fieldset>
      <fieldset disabled={v.saving}>
        <legend className="small">Who may vote. Only connections who added you can.</legend>
        <label className="check small">
          <input type="checkbox" checked={!v.notVoting} onChange={(e) => v.setNotVoting(!e.target.checked)} />
          You
        </label>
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
      </fieldset>
      <label>
        Voting closes
        <input
          type="datetime-local"
          value={v.closes}
          onChange={(e) => v.setCloses(e.target.value)}
          readOnly={v.saving}
          required
        />
      </label>
      <fieldset disabled={v.saving}>
        <legend className="small">Who can read it</legend>
        <label className="check small">
          <input type="radio" name="vote-readers" checked={!v.isPrivate} onChange={() => v.setPrivate(false)} />
          Everyone
        </label>
        <label className="check small">
          <input type="radio" name="vote-readers" checked={v.isPrivate} onChange={() => v.setPrivate(true)} />
          Only the voters
        </label>
      </fieldset>
      <details>
        <summary className="small">More</summary>
        <label className="small">
          How many must vote
          <input
            type="number"
            min={1}
            max={v.count}
            value={v.quorum}
            onChange={(e) => v.setQuorum(e.target.value)}
            placeholder={String(Math.ceil(v.count / 2))}
            readOnly={v.saving}
          />
        </label>
        <label className="small">
          The share in percent that an option needs of the votes that are not abstentions, to win: more than
          <input
            type="number"
            min={50}
            max={99}
            value={v.pass}
            onChange={(e) => v.setPass(e.target.value)}
            placeholder="50"
            readOnly={v.saving}
          />
        </label>
        <fieldset disabled={v.saving}>
          <legend className="small">Nothing is decided unless these vote</legend>
          {v.voters
            .filter((p) => p.chosen)
            .map((p) => (
              <label key={p.publicKey} className="check small">
                <input type="checkbox" checked={p.required} onChange={() => v.toggleRequired(p.publicKey)} />
                {p.name}
              </label>
            ))}
        </fieldset>
      </details>
      {v.isPrivate && <p className="warning small">{PRIVATE_WARNING}</p>}
      <p className="muted small">
        A vote cannot be edited, so that nobody votes on something else than they meant. You can remove it, and start
        another.
      </p>
      <ErrorText error={v.error} />
      <div className="row">
        <button type="submit" disabled={!v.canSend}>
          {v.saving ? "Saving…" : "Start the vote"}
        </button>
        <button type="button" className="secondary" disabled={v.saving} onClick={() => setOpen(false)}>
          Cancel
        </button>
        <span className="muted small">
          {atOnce
            ? "Signed, saved and published at once."
            : 'Signed and saved. Nothing is published until you press "Publish".'}
        </span>
      </div>
    </form>
  );
}
