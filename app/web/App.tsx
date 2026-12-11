import { useCallback, useEffect, useState } from "react";
import type { Connections, ConnectionView, Status } from "../types.ts";
import { api } from "./api.ts";

/** Runs an API call, tracking whether it is running and any error it throws. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(undefined);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run };
}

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
        <p className="muted small">Saved to your content repository. Nothing is published until it is pushed.</p>
      </form>
    </section>
  );
}

function Ready({ status, onChange }: { status: Status; onChange: (s: Status) => void }) {
  const profile = status.profile!;
  const [editing, setEditing] = useState(false);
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
      <section className="card">
        <div className="row spread">
          <h2>{profile.handle ?? "(no handle)"}</h2>
          <button className="secondary" onClick={() => setEditing(true)}>
            Edit
          </button>
        </div>
        {profile.bio && <p>{profile.bio}</p>}
        <p className="muted small">
          Profile signed {when(profile.updated)} · {status.meDir}
        </p>
      </section>
      <ConnectionsList />
    </>
  );
}

function ConnectionsList() {
  const [list, setList] = useState<Connections>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    void run(api.connections).then((c) => c && setList(c));
  }, [run]);
  const refresh = () => run(api.refresh).then((c) => c && setList(c));

  return (
    <section className="card">
      <div className="row spread">
        <h2>Connections</h2>
        <button onClick={refresh} disabled={busy}>
          {busy ? "Fetching…" : "Fetch all"}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {list === undefined ? null : list.connections.length === 0 ? (
        <p className="muted">No connections in your profile yet.</p>
      ) : (
        <ul className="connections">
          {list.connections.map((c) => (
            <ConnectionRow key={c.connection.publicKey} c={c} />
          ))}
        </ul>
      )}
      {list !== undefined && list.strays.length > 0 && (
        <>
          <h3>Not in your profile</h3>
          <p className="muted small">
            These are in your connections folder, but no connection in your profile accounts for them. Nothing is read
            from them.
          </p>
          <ul className="strays">
            {list.strays.map((s) => (
              <li key={s}>
                <code>{s}</code>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function ConnectionRow({ c }: { c: ConnectionView }) {
  const { connection, profile } = c;
  const handle = profile?.handle ?? connection.handle;
  return (
    <li>
      <div className="row spread">
        <strong>
          {connection.alias ?? handle ?? <PublicKey id={connection.publicKey} />}
          {connection.alias !== undefined && handle !== undefined && (
            <span className="muted"> · calls themselves {handle}</span>
          )}
        </strong>
        <span className="muted small">{c.fetchedAt ? `fetched ${when(c.fetchedAt)}` : "never fetched"}</span>
      </div>
      <div className="small">
        <span className="type">{connection.type}</span> <PublicKey id={connection.publicKey} />
        <span className="muted"> · {connection.location}</span>
      </div>
      {profile?.bio && <p className="small">{profile.bio}</p>}
      {c.warnings.map((w) => (
        <p key={w} className="warning small">
          {w}
        </p>
      ))}
    </li>
  );
}

function PublicKey({ id }: { id: string }) {
  return (
    <code className="public-key" title={id}>
      {id.slice(0, 8)}…{id.slice(-4)}
    </code>
  );
}

function when(iso: string): string {
  return new Date(iso).toLocaleString();
}

function parent(p: string): string {
  return p.slice(0, p.lastIndexOf("/")) || "/";
}

function base(p: string): string {
  return p.slice(p.lastIndexOf("/") + 1);
}
