/** The people one connection answers or follows, and you do not. */
import { useEffect, useRef, useState } from "react";
import type { Answers, GhostView } from "../types.ts";
import { knowsThem } from "../../src/trust.ts";
import { setLineField } from "../../src/connectionline.ts";
import { day, when } from "./common.tsx";
import { AddConnection } from "./Connections.tsx";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { followerName } from "./Ghost.tsx";
import { everyVersion } from "./itemKey.ts";
import { shortKey } from "./names.ts";
import { useGhosts, usePreviewGhost } from "./queries.ts";
import { TellHost } from "./AskFirst.tsx";
import { Item, Thread, threadKey } from "./Thread.tsx";
import { useCopy } from "./useCopy.ts";
import { useFeedActions } from "./useFeedActions.ts";
import { ghostsPage } from "./usePage.ts";
import { useAskFirst } from "./useAskFirst.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { KeyValue, Pair } from "./ui/KeyValue.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** Since when a connection of yours has followed a ghost, under the connection's name. */
export const connectedSince = (since: string): string => `Connected since ${day(since)}`;

/** How often `who` answered `whom`, and when, as the items claim. */
export function answersInWords(who: string, whom: string, { count, first, latest }: Answers): string {
  const often = count === 1 ? "1 time" : `${count} times`;
  const at = first === latest ? `on ${when(first!)}` : `between ${when(first!)} and ${when(latest!)}`;
  return `${who} answered ${whom} ${often}, ${at}.`;
}

/**
 * `ghost` is the one the link was to. Only that one shows, with the focus and
 * a link to all of them. All show when it is not among them.
 */
export function GhostPage({ connection, ghost }: { connection: string; ghost: string | undefined }) {
  const { data, error } = useGhosts(connection);
  const one = data?.ghosts.find((g) => g.publicKey === ghost);
  const shown = one === undefined ? data?.ghosts : [one];
  const { actions, notice, error: refused, heading } = useFeedActions();
  useEffect(() => {
    heading.current?.focus();
  }, [heading]);
  // Someone who was added is no ghost any more, and "Connect" goes with them.
  useFocusAfter(data && String(data.ghosts.length), () => moveFocus(null, heading.current));
  const who = data?.connection.name ?? shortKey(connection);
  return (
    <Section label={`People ${who} answers or follows that you do not`} heading={heading}>
      <Hint>
        These are ghosts: you see nothing of theirs in your feed. Every name here is what a connection of yours calls
        them, and not proof of who they are.
      </Hint>
      <ErrorText error={refused ?? error} />
      <Notice>{notice}</Notice>
      {data?.ghosts.length === 0 && <Meta>There is nobody.</Meta>}
      {one !== undefined && data!.ghosts.length > 1 && (
        <Act href={ghostsPage(connection)}>Show all {data!.ghosts.length} people</Act>
      )}
      {shown?.map((g) => (
        <Ghost key={g.publicKey} who={who} ghost={g} wanted={g.publicKey === ghost} actions={actions} />
      ))}
    </Section>
  );
}

function Ghost(props: {
  /** What you call the connection. */
  who: string;
  ghost: GhostView;
  wanted: boolean;
  actions: ReturnType<typeof useFeedActions>["actions"];
}) {
  const { who, ghost, wanted, actions } = props;
  const { publicKey, line, others, answered, answers, threads, copiedFrom, problem } = ghost;
  const heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const preview = usePreviewGhost();
  const told = useAskFirst("ghosts", () => preview.mutate(publicKey));
  useEffect(() => {
    if (wanted) heading.current?.focus();
  }, [wanted]);
  return (
    <Section
      // The handle they chose, as the connection's line has it.
      label={line?.handle ?? <PublicKey id={publicKey} />}
      level={3}
      heading={heading}
      aria-label={line?.handle ?? shortKey(publicKey)}
      data-testid="ghost"
      actions={
        <Actions>
          {ghost.located && (
            <Act busy={preview.isPending} waiting="Reading…" onClick={told.start}>
              Preview their posts
            </Act>
          )}
          {line !== undefined && <Act onClick={() => setAdding(true)}>Connect</Act>}
        </Actions>
      }
    >
      <Key publicKey={publicKey} />
      <Section label="Mutual connections" level={4}>
        <Rows>
          <Mutual
            name={who}
            follows={line !== undefined}
            since={line?.since}
            stats={[
              ...(line?.trust === undefined ? [] : [knowsThem(who, line.trust)]),
              ...(answered.count > 0 ? [answersInWords(who, "them", answered)] : []),
              ...(answers.count > 0 ? [answersInWords("They", who, answers)] : []),
            ]}
          />
          {others.map((other) => (
            <Mutual
              key={other.publicKey}
              name={followerName(other)}
              follows
              since={other.since}
              stats={other.trust === undefined ? [] : [knowsThem(followerName(other), other.trust)]}
            />
          ))}
        </Rows>
      </Section>
      <KeyValue>
        {line !== undefined && (
          <>
            <Pair name="Location">
              <code>{line.location}</code>
            </Pair>
            <Pair name="Type">{line.type}</Pair>
          </>
        )}
        {copiedFrom !== undefined && copiedFrom !== line?.location && (
          <Pair name="Read from">
            <code>{copiedFrom}</code>
          </Pair>
        )}
      </KeyValue>
      {problem !== undefined && <Status kind="waits">{problem}</Status>}
      {threads.length > 0 && (
        <Act aria-expanded={open} onClick={() => setOpen(!open)}>
          Show {who}'s answers
        </Act>
      )}
      {open && (
        <Rows>
          {threads.map((t) => (
            <Thread key={threadKey(t)} thread={t} depth={0} actions={actions} onGhostPage />
          ))}
        </Rows>
      )}
      <Previewed located={ghost.located} preview={preview} />
      <TellHost asked={told} />
      {adding && line !== undefined && (
        <Dialog title="Add connection" onClose={() => setAdding(false)}>
          <AddConnection
            line={setLineField(setLineField("", "key", publicKey), "location", line.location)}
            dismiss="Cancel"
            onDone={() => setAdding(false)}
          />
        </Dialog>
      )}
    </Section>
  );
}

/**
 * One connection of yours who follows a ghost, or answers them: the name you
 * have for the connection, since when they have followed the ghost, and what
 * else is known of the two.
 */
function Mutual(props: { name: string; follows: boolean; since: string | undefined; stats: readonly string[] }) {
  const { name, follows, since, stats } = props;
  return (
    <Row data-testid="mutual" start={<strong>{name}</strong>}>
      {!follows && <Meta>Does not follow them</Meta>}
      {since !== undefined && <Meta>{connectedSince(since)}</Meta>}
      {stats.length > 0 && (
        <ul className="tally">
          {stats.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </Row>
  );
}

/** The start of someone's public key, with a button that copies all of it and one that shows all of it. */
function Key({ publicKey }: { publicKey: string }) {
  const [whole, setWhole] = useState(false);
  const { result, copy } = useCopy(publicKey);
  return (
    <Actions>
      <PublicKey id={publicKey} whole={whole} />
      <Act aria-label="Copy public key" onClick={copy}>
        Copy
      </Act>
      <Act aria-label="Show the whole public key" aria-pressed={whole} onClick={() => setWhole(!whole)}>
        {whole ? "Hide" : "Show"}
      </Act>
      <Notice>
        {result === "copied" && "Copied."}
        {result === "failed" && `Your browser did not allow it. The key is ${publicKey}`}
      </Notice>
    </Actions>
  );
}

/** Their public posts, once the user asks for them with the button at the top. */
function Previewed({ located, preview }: { located: boolean; preview: ReturnType<typeof usePreviewGhost> }) {
  if (!located) return <Hint>None of your connections says where they publish.</Hint>;
  const posts = preview.data?.posts;
  return (
    <>
      <Notice>{posts?.length === 0 && "They have no public posts."}</Notice>
      <ErrorText error={preview.error} />
      {posts !== undefined && posts.length > 0 && (
        <Rows data-testid="preview">
          {posts.map((post) => (
            <li key={everyVersion(post)}>
              <Item item={post} />
            </li>
          ))}
        </Rows>
      )}
    </>
  );
}
