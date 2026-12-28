/** The guide on the overview: the walkthrough, played by three people in this page. */
import { useEffect, useState } from "react";
import type { Identity } from "../src/keys.ts";
import type { ThreadView } from "../src/views.ts";
import { shortKey } from "./common.tsx";
import { newIdentities, type PersonView, viewOf, type Written } from "./sim.ts";
import { HANDLES, play, STEPS } from "./steps.ts";

interface Shown {
  readonly count: number;
  readonly views: readonly PersonView[];
  readonly last: Written | undefined;
}

/** Plays the first `count` steps and reads what each person then sees. */
async function show(identities: readonly Identity[], count: number, start: number): Promise<Shown> {
  const world = await play(identities, count, start);
  const views = await Promise.all(HANDLES.map((handle) => viewOf(world, handle)));
  return { count, views, last: world.last };
}

export function Guide() {
  const [identities, setIdentities] = useState<readonly Identity[]>();
  const [start] = useState(() => Date.now() - 3_600_000);
  const [count, setCount] = useState(1);
  const [shown, setShown] = useState<Shown>();
  const [error, setError] = useState(false);

  // WebCrypto is outside React: the keys are made once, when the guide appears.
  useEffect(() => {
    newIdentities(HANDLES).then(setIdentities, () => setError(true));
  }, []);
  useEffect(() => {
    if (identities === undefined) return;
    let current = true;
    show(identities, count, start).then(
      (next) => current && setShown(next),
      () => setError(true),
    );
    return () => {
      current = false;
    };
  }, [identities, count, start]);

  if (error) {
    return (
      <p role="alert">
        The guide makes real key pairs in this page, and this browser cannot make the kind nntp2 uses, Ed25519. A
        current version of Chrome, Edge, Firefox or Safari can.
      </p>
    );
  }
  if (shown === undefined) return <p role="status">Making three key pairs…</p>;

  const step = STEPS[shown.count - 1]!;
  return (
    <div className="guide">
      <ol className="dots" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button
              type="button"
              className={i + 1 < shown.count ? "past" : undefined}
              aria-current={i + 1 === shown.count ? "step" : undefined}
              aria-label={`Step ${i + 1}: ${s.title}`}
              onClick={() => setCount(i + 1)}
            >
              {i + 1}
            </button>
          </li>
        ))}
      </ol>

      <div className="now prose-wide" aria-live="polite">
        <p className="eyebrow">
          Step {shown.count} of {STEPS.length}
        </p>
        <h3>{step.title}</h3>
        <p>{step.does}</p>
        <p className="sees">{step.sees}</p>
      </div>
      <div className="row">
        <button
          type="button"
          className="secondary"
          disabled={shown.count === 1}
          onClick={() => setCount(shown.count - 1)}
        >
          Back
        </button>
        <button type="button" disabled={shown.count === STEPS.length} onClick={() => setCount(shown.count + 1)}>
          Next
        </button>
        <a href={`./cryptography-more.html#${step.context}`}>What the keys do in this step</a>
      </div>

      <div className="people">
        {shown.views.map((view) => (
          <PersonCard key={view.handle} view={view} acting={step.who.includes(view.handle)} />
        ))}
      </div>

      {shown.last !== undefined && (
        <details className="file">
          <summary>See the last file this step wrote, by {shown.last.by}</summary>
          <SignedFile text={shown.last.text} />
          <p className="small muted">
            This is the whole file. The first line is the signature, made with {shown.last.by}'s private key, of every
            byte after it. Anyone can check it with the public key in the <code>author</code> line.
          </p>
        </details>
      )}
    </div>
  );
}

/** A signed file, with its signature in the private key's colour and its author in the public key's. */
export function SignedFile({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <pre>
      {lines.map((line, i) => {
        const kind =
          line.startsWith("sig: ") && i === 0 ? "sig" : /^(author|connection): /.test(line) ? "author" : undefined;
        return (
          <span key={i} className={kind}>
            {line}
            {i < lines.length - 1 ? "\n" : ""}
          </span>
        );
      })}
    </pre>
  );
}

const plural = new Intl.PluralRules("en");

function PersonCard({ view, acting }: { view: PersonView; acting: boolean }) {
  return (
    <article className={acting ? "card person acting" : "card person"}>
      <header>
        <h4>{view.handle}</h4>
        <p className="small">
          <span className="key" title="Their public key">
            {shortKey(view.publicKey)}
          </span>
        </p>
        <p className="small muted">
          {view.connections.length === 0 ? "Pulls from nobody" : `Pulls from ${view.connections.join(", ")}`}
        </p>
        <p className={view.unpublished === 0 ? "small muted" : "small unpublished"}>
          {view.unpublished === 0
            ? "Everything is published"
            : plural.select(view.unpublished) === "one"
              ? "1 change is not published"
              : `${view.unpublished} changes are not published`}
        </p>
      </header>
      {view.feed.threads.length === 0 ? (
        <p className="small muted">No posts yet.</p>
      ) : (
        view.feed.threads.map((thread, i) => (
          <div className="thread" key={i}>
            <Thread thread={thread} />
          </div>
        ))
      )}
    </article>
  );
}

function Thread({ thread }: { thread: ThreadView }) {
  const { item, missing } = thread;
  return (
    <>
      {item !== undefined && (
        <div className="item">
          <p className="by">
            {item.name !== undefined ? (
              <strong>{item.name}</strong>
            ) : (
              <span className="key">{shortKey(item.author)}</span>
            )}
            {item.edited && " · edited"}
            {thread.toVersion !== undefined && " · to an earlier version"}
          </p>
          {item.title !== undefined && <p className="title">{item.title}</p>}
          <p>{item.text}</p>
        </div>
      )}
      {missing !== undefined && (
        <p className="item missing">
          Something by{" "}
          {missing.name !== undefined ? (
            <strong>{missing.name}</strong>
          ) : (
            <span className="key">{shortKey(missing.author)}</span>
          )}{" "}
          that is not here.
        </p>
      )}
      {thread.reactions.length > 0 && (
        <p className="reactions">{thread.reactions.map((r) => `${r.emoji} ${r.count}`).join("  ")}</p>
      )}
      {thread.replies.length > 0 && (
        <div className="replies">
          {thread.replies.map((reply, i) => (
            <Thread key={i} thread={reply} />
          ))}
        </div>
      )}
    </>
  );
}
