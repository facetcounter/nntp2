/**
 * The first picture on the entry page: the feed of one person's reader, and
 * beside it the three folders it combines, one to a tab. The visitor can act
 * as each of the three.
 */
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { Identity } from "../src/keys.ts";
import type { Feed, ThreadView } from "../src/views.ts";
import { erase, type FileView, filesOf, newMix, write } from "./mix.ts";
import { feedFrom, newIdentities, type World } from "./sim.ts";
import { HANDLES } from "./steps.ts";

const [ME, BRIAN, PHIL] = HANDLES;

interface Owner {
  readonly handle: string;
  readonly name: string;
  /** The class that gives this person a colour. */
  readonly tone: string;
}
const OWNERS: readonly Owner[] = [
  { handle: ME, name: "facetcounter", tone: "you" },
  { handle: BRIAN, name: "Brian", tone: "brian" },
  { handle: PHIL, name: "Phil", tone: "phil" },
];
/** The person whose feed the picture shows. */
const READER = OWNERS[0]!;
const ownerOf = (handle: string | undefined): Owner | undefined => OWNERS.find((o) => o.handle === handle);

interface Shown {
  readonly files: readonly (readonly FileView[])[];
  readonly feed: Feed;
}

const START =
  "Choose a folder, add a file to it or delete one, and watch the feed. Deleting does not reach the copies other people have already made.";

async function shownIn(world: World): Promise<Shown> {
  const files = await Promise.all(HANDLES.map((handle) => filesOf(world, handle)));
  return { files, feed: await feedFrom(world, ME, [BRIAN, PHIL]) };
}

/** The picture as it first appears. */
async function firstMix(as: readonly Identity[]): Promise<{ world: World; shown: Shown }> {
  const world = await newMix(as, Date.now() - 3_600_000);
  return { world, shown: await shownIn(world) };
}

export function Mix() {
  const [identities, setIdentities] = useState<readonly Identity[]>();
  const [world, setWorld] = useState<World>();
  const [shown, setShown] = useState<Shown>();
  const [hot, setHot] = useState<string>();
  const [owner, setOwner] = useState<Owner>(READER);
  /** What is typed and not added yet, for each person. */
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [note, setNote] = useState(START);
  const [error, setError] = useState(false);
  /** The reply that is typed and not added yet, and the content it answers, for each person. */
  const [replies, setReplies] = useState<Readonly<Record<string, { text: string; to?: string }>>>({});
  const inputId = useId();
  const replyId = useId();
  const baseId = useId();
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({});
  const text = drafts[owner.handle] ?? "";
  const reply = replies[owner.handle] ?? { text: "" };

  /** The arrow keys, Home and End move between the tabs, as in any set of tabs. */
  function arrows(e: KeyboardEvent): void {
    const at = OWNERS.indexOf(owner);
    const moves: Partial<Record<string, number>> = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: -1 };
    const to = moves[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = OWNERS.at(to % OWNERS.length)!;
    setOwner(next);
    tabs.current[next.handle]?.focus();
  }

  async function read(of: World): Promise<void> {
    setShown(await shownIn(of));
  }

  async function begin(as: readonly Identity[]): Promise<void> {
    const first = await firstMix(as);
    setWorld(first.world);
    setShown(first.shown);
    setNote(START);
  }

  // WebCrypto is outside React: the keys are made once, when the picture appears.
  useEffect(() => {
    newIdentities(HANDLES)
      .then(async (made) => {
        const first = await firstMix(made);
        setIdentities(made);
        setWorld(first.world);
        setShown(first.shown);
      })
      .catch(() => setError(true));
  }, []);

  if (error) {
    return (
      <p role="alert">
        This picture makes real signed files in the page, and this browser cannot make the kind of key nntp2 uses,
        Ed25519. A current version of Chrome, Edge, Firefox or Safari can.
      </p>
    );
  }
  if (identities === undefined || world === undefined || shown === undefined)
    return <p role="status">Writing the files…</p>;

  /** What the person can answer: every file in the other two folders. */
  const others = OWNERS.flatMap((o, i) => (o === owner ? [] : shown.files[i]!.map((file) => ({ file, by: o.name }))));
  const answered = others.find(({ file }) => file.content === reply.to) ?? others[0];

  async function submitReply(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (reply.text.trim() === "" || answered === undefined) return;
    await write(world!, owner.handle, reply.text.trim(), answered.file.key);
    await read(world!);
    setReplies({ ...replies, [owner.handle]: { text: "" } });
    setNote(
      `${owner.name} replied to ${answered.by}. The reply is a file in ${owner.name}'s own folder that names the file it answers. ${answered.by}'s folder did not change. The reader put the two together.`,
    );
  }

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (text.trim() === "") return;
    await write(world!, owner.handle, text.trim());
    await read(world!);
    setDrafts({ ...drafts, [owner.handle]: "" });
    setNote(
      `${owner.name} posted by adding a file to a folder. It shows in the feed of everyone who reads that folder. Nobody else's folder changed.`,
    );
  }

  async function discard(file: FileView): Promise<void> {
    erase(world!, owner.handle, file.id);
    setHot(undefined);
    await read(world!);
    setNote(
      file.replyTo === undefined
        ? `${owner.name} deleted a file, and asked nobody. A reply to it stays, because it is its author's file. So does any copy someone already made: you own your files, not their copies.`
        : `${owner.name} deleted a reply, and asked nobody. The post it answered is untouched, because it is its author's file. Copies other people already made stay with them.`,
    );
  }

  return (
    <div className="mix">
      <article className="reader">
        <header>
          <h3>{READER.name}'s feed</h3>
          <p>
            The reader copies the folders {READER.name} chose and combines them, on {READER.name}'s own machine.
          </p>
        </header>
        <div className="threads">
          {shown.feed.threads.map((thread) => (
            <div className="thread" key={contentOf(thread)}>
              <Entry thread={thread} world={world} hot={hot} setHot={setHot} />
            </div>
          ))}
        </div>
      </article>

      <div className="weave" aria-hidden="true">
        {OWNERS.map((owner) => (
          <span key={owner.handle} className={`tone-${owner.tone}`} />
        ))}
      </div>

      <div className="folders">
        <div role="tablist" aria-label="Whose files to see">
          {OWNERS.map((o) => (
            <button
              key={o.handle}
              ref={(button) => void (tabs.current[o.handle] = button)}
              type="button"
              role="tab"
              id={`${baseId}-${o.tone}`}
              className={`tone-${o.tone}`}
              aria-selected={o === owner}
              aria-controls={`${baseId}-panel`}
              tabIndex={o === owner ? 0 : -1}
              onClick={() => setOwner(o)}
              onKeyDown={arrows}
            >
              {o.name}
            </button>
          ))}
        </div>
        <article
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-${owner.tone}`}
          className={`folder tone-${owner.tone}`}
        >
          <header>
            <h3>{owner.name}'s files</h3>
            <p>
              Only {owner.name} can change this folder. Here, you act as {owner.name}.
            </p>
          </header>
          <ul className="sheets">
            {shown.files[OWNERS.indexOf(owner)]!.map((file) => (
              <li
                key={file.content}
                className={hot === file.content ? "sheet lit" : "sheet"}
                onMouseEnter={() => setHot(file.content)}
                onMouseLeave={() => setHot(undefined)}
              >
                <p className="path">
                  {file.path}
                  <button
                    type="button"
                    className="link"
                    aria-label={`Delete ${owner.name}'s file: ${file.text}`}
                    onClick={() => void discard(file)}
                  >
                    Delete
                  </button>
                </p>
                <p>{file.text}</p>
                {file.replyTo !== undefined && <p className="to">reply to {ownerOf(file.replyTo)?.name}</p>}
              </li>
            ))}
          </ul>
          <form onSubmit={(e) => void submit(e)}>
            <label htmlFor={inputId} className="unseen">
              Write a post as {owner.name}
            </label>
            <input
              id={inputId}
              value={text}
              onChange={(e) => setDrafts({ ...drafts, [owner.handle]: e.target.value })}
              placeholder={`Write a post as ${owner.name}…`}
              maxLength={80}
            />
            <button type="submit" disabled={text.trim() === ""}>
              Add file
            </button>
          </form>
          {answered !== undefined && (
            <form className="answer" onSubmit={(e) => void submitReply(e)}>
              <label htmlFor={`${replyId}-to`}>Reply to</label>
              <select
                id={`${replyId}-to`}
                value={answered.file.content}
                onChange={(e) => setReplies({ ...replies, [owner.handle]: { ...reply, to: e.target.value } })}
              >
                {others.map(({ file, by }) => (
                  <option key={file.content} value={file.content}>
                    {by}: {file.text}
                  </option>
                ))}
              </select>
              <label htmlFor={`${replyId}-text`} className="unseen">
                Write a reply as {owner.name}
              </label>
              <input
                id={`${replyId}-text`}
                value={reply.text}
                onChange={(e) => setReplies({ ...replies, [owner.handle]: { ...reply, text: e.target.value } })}
                placeholder={`Write a reply as ${owner.name}…`}
                maxLength={80}
              />
              <button type="submit" disabled={reply.text.trim() === ""}>
                Add reply
              </button>
            </form>
          )}
        </article>
      </div>

      <div className="caption">
        <p role="status">{note}</p>
        {note !== START && (
          <button type="button" className="link" onClick={() => void begin(identities)}>
            Start again
          </button>
        )}
      </div>
    </div>
  );
}

/** `<public key>/<contentid>` of what a thread starts with. An item's key also names its version. */
const contentOf = ({ item, missing }: ThreadView): string =>
  (item?.key ?? missing!.ref).split("/").slice(0, 2).join("/");

interface EntryProps {
  readonly thread: ThreadView;
  readonly world: World;
  readonly hot: string | undefined;
  readonly setHot: (content: string | undefined) => void;
}

function Entry({ thread, world, hot, setHot }: EntryProps) {
  const { item, missing } = thread;
  const content = contentOf(thread);
  const author = item?.author ?? missing!.author;
  const owner = ownerOf(world.people.find((p) => p.identity.publicKey === author)?.handle);
  return (
    <>
      <div
        className={`entry tone-${owner?.tone ?? "nobody"}${hot === content ? " lit" : ""}${item === undefined ? " gone" : ""}`}
        onMouseEnter={() => setHot(content)}
        onMouseLeave={() => setHot(undefined)}
      >
        {item === undefined ? (
          <p>{owner === undefined ? "This file is not here." : `${owner.name} deleted this file.`}</p>
        ) : (
          <>
            <p className="by">
              <strong>{owner?.name}</strong>
              <span>from {owner?.name}'s files</span>
            </p>
            <p>{item.text}</p>
          </>
        )}
      </div>
      {thread.replies.length > 0 && (
        <div className="replies">
          {thread.replies.map((reply) => (
            <Entry key={contentOf(reply)} thread={reply} world={world} hot={hot} setHot={setHot} />
          ))}
        </div>
      )}
    </>
  );
}
