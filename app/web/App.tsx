import { useCallback, useEffect, useState } from "react";
import { formatConnectionLine } from "../../src/connectionline.ts";
import type { Status } from "../types.ts";
import { api } from "./api.ts";
import { PublicKey, when } from "./common.tsx";
import { ConnectionsList } from "./Connections.tsx";
import { Feed } from "./Feed.tsx";
import { PublishBar } from "./Publish.tsx";
import { useAction } from "./useAction.ts";

export function App() {
  const [status, setStatus] = useState<Status>();
  const { busy, error, run } = useAction();
  const check = useCallback(() => run(api.status).then((s) => s && setStatus(s)), [run]);
  useEffect(() => void check(), [check]);

  return (
    <main>
      <header>
        <h1>nntp2</h1>
        {status?.publicKey && <PublicKey id={status.publicKey} />}
      </header>
      {error && <p className="error">{error}</p>}
      {status === undefined ? (
        <p className="muted">{busy ? "Working out who you are…" : ""}</p>
      ) : status.stage === "no-repo" ? (
        <NoRepo
          status={status}
          onCheck={check}
          onClone={(location) => run(() => api.init(location)).then((s) => s && setStatus(s))}
          busy={busy}
        />
      ) : status.stage === "no-key" ? (
        <NoKey status={status} onCheck={check} busy={busy} onCreate={() => run(api.keygen).then((s) => s && setStatus(s))} />
      ) : status.stage === "no-profile" ? (
        <ProfileForm title="Make your profile" onSave={(c) => run(() => api.profile(c)).then((s) => s && setStatus(s))} busy={busy} />
      ) : (
        <Ready status={status} onChange={setStatus} />
      )}
    </main>
  );
}

function Steps({ at }: { at: number }) {
  const names = ["Content repository", "Key", "Profile"];
  return (
    <ol className="steps">
      {names.map((n, i) => (
        <li key={n} className={i < at ? "done" : i === at ? "now" : ""}>
          {n}
        </li>
      ))}
    </ol>
  );
}

function NoRepo(props: { status: Status; onCheck: () => void; onClone: (location: string) => void; busy: boolean }) {
  const { status, onCheck, onClone, busy } = props;
  const [location, setLocation] = useState("");
  return (
    <section className="card">
      <Steps at={0} />
      <h2>Clone your content repository</h2>
      <p>
        Your content lives in a git repository of your own, separate from this code. Create an empty public
        repository on GitHub named <code>&lt;handle&gt;-nntp2</code>, then paste its git URL here:
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onClone(location);
        }}
      >
        <label>
          Git URL
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="git@github.com:<you>/<handle>-nntp2.git"
            required
          />
        </label>
        <div className="row">
          <button type="submit" disabled={busy}>
            {busy ? "Cloning…" : "Clone"}
          </button>
        </div>
      </form>
      <h3>Or clone it yourself</h3>
      <pre>{`cd ${parent(status.meDir)}\ngit clone git@github.com:<you>/<handle>-nntp2.git ${base(status.meDir)}`}</pre>
      <button className="secondary" onClick={onCheck} disabled={busy}>
        Check again
      </button>
    </section>
  );
}

function NoKey(props: { status: Status; onCheck: () => void; onCreate: () => void; busy: boolean }) {
  const { status, onCheck, onCreate, busy } = props;
  return (
    <section className="card">
      <Steps at={1} />
      <h2>Set up your key</h2>
      <p>
        Your key is your identity. There is no account and no password reset: if the key is lost, the identity is
        lost with it.
      </p>
      <div className="choices">
        <div>
          <h3>Create a new identity</h3>
          <p>Makes a new key in your content repository. Git is set to ignore it, so it is never published.</p>
          <button onClick={onCreate} disabled={busy}>
            Create a new identity
          </button>
        </div>
        <div>
          <h3>I already have a key</h3>
          <p>Copy your backed-up key file into place, then check again. The key never passes through this page.</p>
          <pre>{`cd ${parent(status.keyFile)}\ncp <your backup> ${base(status.keyFile)}\nchmod 600 ${base(status.keyFile)}`}</pre>
          <button className="secondary" onClick={onCheck} disabled={busy}>
            Check again
          </button>
        </div>
      </div>
    </section>
  );
}

function ProfileForm(props: {
  title: string;
  handle?: string;
  bio?: string;
  onSave: (change: { handle: string; bio: string }) => void;
  onCancel?: () => void;
  busy: boolean;
}) {
  const [handle, setHandle] = useState(props.handle ?? "");
  const [bio, setBio] = useState(props.bio ?? "");
  return (
    <section className="card">
      {props.onCancel === undefined && <Steps at={2} />}
      <h2>{props.title}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          props.onSave({ handle, bio });
        }}
      >
        <label>
          Handle
          <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="facetcounter" required />
        </label>
        <p className="muted small">What you call yourself. It proves nothing: anyone can pick any handle.</p>
        <label>
          About you
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} />
        </label>
        <div className="row">
          <button type="submit" disabled={props.busy}>
            Sign and save
          </button>
          {props.onCancel && (
            <button type="button" className="secondary" onClick={props.onCancel}>
              Cancel
            </button>
          )}
        </div>
        <p className="muted small">Saved to your content repository. Nothing is published until you press "Publish".</p>
      </form>
    </section>
  );
}

function Ready({ status, onChange }: { status: Status; onChange: (s: Status) => void }) {
  const profile = status.profile!;
  const [editing, setEditing] = useState(false);
  const [posted, setPosted] = useState(0);
  const [fetched, setFetched] = useState(0);
  const { busy, error, run } = useAction();

  if (editing) {
    return (
      <>
        {error && <p className="error">{error}</p>}
        <ProfileForm
          title="Edit your profile"
          {...(profile.handle === undefined ? {} : { handle: profile.handle })}
          bio={profile.bio}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={(c) =>
            run(() => api.profile(c)).then((s) => {
              if (s) {
                onChange(s);
                setEditing(false);
              }
            })
          }
        />
      </>
    );
  }
  return (
    <>
      <PublishBar revision={`${profile.updated} ${posted}`} />
      <section className="card">
        <div className="row spread">
          <h2>{profile.handle ?? "(no handle)"}</h2>
          <button className="secondary" onClick={() => setEditing(true)}>
            Edit
          </button>
        </div>
        <AddMe location={status.location} publicKey={profile.publicKey} handle={profile.handle} />
        {profile.bio && <p>{profile.bio}</p>}
        <p className="muted small">
          Profile signed {when(profile.updated)} · {status.meDir}
        </p>
      </section>
      <Feed revision={`${profile.updated} ${fetched}`} onSaved={() => setPosted((n) => n + 1)} />
      <ConnectionsList
        onProfileChange={() => void api.status().then(onChange, () => undefined)}
        onFetched={() => setFetched((n) => n + 1)}
      />
    </>
  );
}

/**
 * The `connection` line for you, as it will stand in the profile of someone
 * who adds you, with a button that copies it.
 */
function AddMe(props: { location: string | undefined; publicKey: string; handle: string | undefined }) {
  const { location, publicKey, handle } = props;
  const [copied, setCopied] = useState(false);
  if (location === undefined) {
    return (
      <p className="muted small">
        Your content repository has no <code>origin</code>, so no one can add you as a connection yet.
      </p>
    );
  }
  const line = formatConnectionLine({
    publicKey,
    type: "pull",
    location,
    ...(handle === undefined ? {} : { handle }),
    others: [],
  });
  return (
    <div className="add-me small">
      <div className="row">
        <span>Add me as a connection:</span>
        <button
          className="secondary small"
          onClick={() =>
            void navigator.clipboard.writeText(line).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre>{line}</pre>
      <p className="muted">
        Send this to someone who wants to read you. They paste it into "Add connection" in their app. It works once your
        profile is published.
      </p>
    </div>
  );
}

function parent(p: string): string {
  return p.slice(0, p.lastIndexOf("/")) || "/";
}

function base(p: string): string {
  return p.slice(p.lastIndexOf("/") + 1);
}
