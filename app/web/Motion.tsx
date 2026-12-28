import { useId, useRef } from "react";
import { VOTE_WARNING } from "../../src/privacy.ts";
import type { MotionView, VoterView } from "../types.ts";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { shortKey } from "./names.ts";
import { useMotion } from "./useMotion.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";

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
  const card = useRef<HTMLDivElement>(null);
  // Each button goes once there is nothing more for it to do.
  useFocusAfter(`${m.canVote} ${m.canSign} ${motion.final}`, () => moveFocus(null, card.current));
  const voted = motion.voters - motion.notVoted.length;
  const option = (n: number | "abstain") => (n === "abstain" ? "Abstain" : `${n}. ${motion.options[n - 1]!.text}`);
  return (
    <div className="motion" data-testid="motion" ref={card} id={`motion-${motion.key}`} tabIndex={-1}>
      {motion.text !== "" && <p className="text">{motion.text}</p>}
      <Meta>
        {voted} of {motion.voters} have voted.{" "}
        {motion.over && motion.notVoted.length === 0 ? (
          "Everyone has voted, so voting is over."
        ) : (
          <>
            {motion.over ? "Voting closed " : "Voting closes "}
            <Time at={motion.closes} />.
          </>
        )}
      </Meta>
      <ul className="tally">
        {motion.options.map((o, i) => (
          <li key={i}>
            {option(i + 1)}: <strong>{o.count}</strong>
            {o.voters.length > 0 && ` (${names(o.voters)})`}
          </li>
        ))}
        <li>
          Abstain: <strong>{motion.abstain.length}</strong>
          {motion.abstain.length > 0 && ` (${names(motion.abstain)})`}
        </li>
      </ul>
      {motion.notVoted.length > 0 && <Meta>Not voted yet: {names(motion.notVoted)}.</Meta>}
      {motion.required.length > 0 && <Meta>Nothing is decided unless {names(motion.required)} vote.</Meta>}
      <Status kind={motion.final ? "done" : "note"}>
        <strong>{motion.outcome}</strong> {motion.signing}
      </Status>
      {motion.mine !== undefined && <Meta>Your vote: {option(motion.mine)}.</Meta>}
      {motion.notes.map((note) => (
        <Hint key={note}>{note}</Hint>
      ))}
      {motion.broken !== undefined && (
        <Status kind="failed" data-testid="broken">
          <p>
            <strong>This vote is broken.</strong> The count above still stands. If you disagree with it, start the vote
            again.
          </p>
          {motion.broken.map((why) => (
            <p key={why}>{why}</p>
          ))}
        </Status>
      )}
      {m.canVote && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            m.vote();
          }}
        >
          <Choices legend="Your vote" one disabled={m.busy} aria-describedby={warning}>
            {motion.options.map((_, i) => (
              <Choice key={i} chosen={m.choice === i + 1} onChange={() => m.setChoice(i + 1)}>
                {option(i + 1)}
              </Choice>
            ))}
            <Choice chosen={m.choice === "abstain"} onChange={() => m.setChoice("abstain")}>
              Abstain
            </Choice>
          </Choices>
          <Hint id={warning}>{VOTE_WARNING}</Hint>
          <Actions>
            <Button type="submit" busy={m.busy} disabled={m.choice === undefined}>
              Vote
            </Button>
          </Actions>
        </form>
      )}
      <ErrorText error={m.error} />
      <Actions>
        {m.canSign && (
          <Button busy={m.busy} onClick={m.startSigning}>
            Sign this result
          </Button>
        )}
        {!motion.final && (
          <Act busy={m.busy} onClick={m.fetchVotes}>
            Fetch the votes
          </Act>
        )}
      </Actions>
      {m.asked?.kind === "fetch" && (
        <Dialog title="Fetch the votes?" onClose={m.cancel}>
          <p>{m.asked.question}</p>
          <Actions>
            <Act onClick={m.cancel}>Cancel</Act>
            <Button onClick={m.agree}>Fetch the votes</Button>
          </Actions>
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
            <ul className="tally">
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
          <Actions>
            <Act onClick={m.cancel}>Cancel</Act>
            <Button onClick={m.agree}>Sign</Button>
          </Actions>
        </Dialog>
      )}
    </div>
  );
}
