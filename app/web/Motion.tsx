import { useId } from "react";
import { VOTE_WARNING } from "../../src/privacy.ts";
import type { MotionView, VoterView } from "../types.ts";
import { when } from "./common.tsx";
import { shortKey } from "./names.ts";
import { useMotion } from "./useMotion.ts";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";

/** What to call a voter. */
const voterName = ({ name, publicKey, me }: VoterView) => (me ? "you" : (name ?? shortKey(publicKey)));
const names = (voters: readonly VoterView[]) => new Intl.ListFormat(undefined).format(voters.map(voterName));

/**
 * A vote, under its question: the text, the count with who voted for what,
 * the outcome, what is odd about it, and what the user can do. Every number
 * is written out, so that nothing depends on colour.
 */
export function Motion({ motion }: { motion: MotionView }) {
  const m = useMotion(motion);
  const warning = useId();
  const voted = motion.voters - motion.notVoted.length;
  const option = (n: number | "abstain") => (n === "abstain" ? "Abstain" : `${n}. ${motion.options[n - 1]!.text}`);
  return (
    <div className="motion" data-testid="motion" id={`motion-${motion.key}`} tabIndex={-1}>
      {motion.text !== "" && <p className="text">{motion.text}</p>}
      <p className="small">
        {voted} of {motion.voters} have voted.{" "}
        {motion.over
          ? motion.notVoted.length === 0
            ? "Everyone has voted, so voting is over."
            : `Voting closed ${when(motion.closes)}.`
          : `Voting closes ${when(motion.closes)}.`}
      </p>
      <ul className="tally small">
        {motion.options.map((o, i) => (
          <li key={i}>
            {option(i + 1)}: <strong>{o.count}</strong>
            {o.voters.length > 0 && <span className="muted"> ({names(o.voters)})</span>}
          </li>
        ))}
        <li>
          Abstain: <strong>{motion.abstain.length}</strong>
          {motion.abstain.length > 0 && <span className="muted"> ({names(motion.abstain)})</span>}
        </li>
      </ul>
      {motion.notVoted.length > 0 && <p className="small muted">Not voted yet: {names(motion.notVoted)}.</p>}
      {motion.required.length > 0 && (
        <p className="small muted">Nothing is decided unless {names(motion.required)} vote.</p>
      )}
      <p>
        <strong>{motion.outcome}</strong> {motion.signing}
      </p>
      {motion.mine !== undefined && <p className="small">Your vote: {option(motion.mine)}.</p>}
      {motion.notes.length > 0 && (
        <ul className="small muted">
          {motion.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {motion.broken !== undefined && (
        <div className="warning small" data-testid="broken">
          <p>
            <strong>This vote is broken.</strong> The count above still stands. If you disagree with it, start the vote
            again.
          </p>
          <ul>
            {motion.broken.map((why) => (
              <li key={why}>{why}</li>
            ))}
          </ul>
        </div>
      )}
      {m.canVote && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            m.vote();
          }}
        >
          <fieldset disabled={m.busy} aria-describedby={warning}>
            <legend>Your vote</legend>
            {motion.options.map((o, i) => (
              <label key={i} className="check">
                <input
                  type="radio"
                  name={`choice-${motion.key}`}
                  checked={m.choice === i + 1}
                  onChange={() => m.setChoice(i + 1)}
                />
                {option(i + 1)}
              </label>
            ))}
            <label className="check">
              <input
                type="radio"
                name={`choice-${motion.key}`}
                checked={m.choice === "abstain"}
                onChange={() => m.setChoice("abstain")}
              />
              Abstain
            </label>
          </fieldset>
          <div className="row">
            <button type="submit" disabled={m.busy || m.choice === undefined}>
              Vote
            </button>
            <span id={warning} className="warning small">
              {VOTE_WARNING}
            </span>
          </div>
        </form>
      )}
      <ErrorText error={m.error} />
      <div className="row">
        {m.canSign && (
          <button disabled={m.busy} onClick={m.startSigning}>
            Sign this result
          </button>
        )}
        {!motion.final && (
          <button className="secondary" disabled={m.busy} onClick={m.fetchVotes}>
            Fetch the votes
          </button>
        )}
      </div>
      {m.asked?.kind === "fetch" && (
        <Dialog title="Fetch the votes?" onClose={m.cancel}>
          <p>{m.asked.question}</p>
          <div className="row end">
            <button className="secondary" onClick={m.cancel}>
              Cancel
            </button>
            <button onClick={m.agree}>Fetch the votes</button>
          </div>
        </Dialog>
      )}
      {m.asked?.kind === "sign" && (
        <Dialog title="Sign this result?" onClose={m.cancel}>
          <p>
            <strong>{m.asked.result.outcome}</strong>
          </p>
          {m.asked.result.votes.length === 0 ? (
            <p>Nobody voted.</p>
          ) : (
            <ul>
              {m.asked.result.votes.map((v) => (
                <li key={v.publicKey}>
                  {v.name}: {option(v.choice)}
                </li>
              ))}
            </ul>
          )}
          <p>
            Your signature is published, and others keep it. More than half of the voters signing it makes it final.
          </p>
          <div className="row end">
            <button className="secondary" onClick={m.cancel}>
              Cancel
            </button>
            <button onClick={m.agree}>Sign</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
