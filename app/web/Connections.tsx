import { useEffect, useState } from "react";
import type { Connections, ConnectionView } from "../types.ts";
import { api } from "./api.ts";
import { PublicKey, when } from "./common.tsx";
import { useAction } from "./useAction.ts";

/** Shown after a disconnect. Matches `DISCONNECTED` in src/connections.ts. */
const DISCONNECTED =
  "Your profile listed this connection publicly while the line was there, and copies of that profile may remain.";

/**
 * Your connections, the form that adds one, and the strays. `onProfileChange`
 * is called after a connection is added or removed, since that signs a new profile.
 * `onFetched` is called after "Fetch all", since the copies have changed.
 */
export function ConnectionsList(props: { onProfileChange: () => void; onFetched: () => void }) {
  const { onProfileChange, onFetched } = props;
  const [list, setList] = useState<Connections>();
  const [added, setAdded] = useState<ConnectionView>();
  const [notice, setNotice] = useState<string>();
  const { busy, error, run } = useAction();
  useEffect(() => {
    void run(api.connections).then((c) => c && setList(c));
  }, [run]);
  const refresh = () =>
    run(api.refresh).then((c) => {
      if (!c) return;
      setList(c);
      onFetched();
    });
  const remove = (view: ConnectionView) =>
    run(() => api.disconnect(view.connection.publicKey)).then((c) => {
      if (!c) return;
      setList(c);
      setNotice(`Removed ${view.dir} from your profile. ${DISCONNECTED} Nothing is published until you press "Publish".`);
      onProfileChange();
      onFetched();
    });

  return (
    <section className="card">
      <div className="row spread">
        <h2>Connections</h2>
        <button onClick={refresh} disabled={busy}>
          {busy ? "Working…" : "Fetch all"}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice small">{notice}</p>}
      <AddConnection
        busy={busy}
        onAdd={(request) =>
          run(() => api.connect(request)).then((c) => {
            if (!c) return false;
            setList(c);
            setAdded(c.connections.find((v) => v.connection.location === request.location));
            onProfileChange();
            return true;
          })
        }
      />
      {added && <Added view={added} onClose={() => setAdded(undefined)} />}
      {list === undefined ? null : list.connections.length === 0 ? (
        <p className="muted">No connections in your profile yet.</p>
      ) : (
        <ul className="connections">
          {list.connections.map((c) => (
            <ConnectionRow key={c.connection.publicKey} c={c} busy={busy} onRemove={() => void remove(c)} />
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

interface Request {
  location: string;
  alias?: string;
  key?: string;
}

function AddConnection(props: { busy: boolean; onAdd: (r: Request) => Promise<boolean> }) {
  const [location, setLocation] = useState("");
  const [alias, setAlias] = useState("");
  const [key, setKey] = useState("");
  return (
    <form
      className="add-connection"
      onSubmit={(e) => {
        e.preventDefault();
        void props
          .onAdd({
            location: location.trim(),
            ...(alias.trim() ? { alias: alias.trim() } : {}),
            ...(key.trim() ? { key: key.trim() } : {}),
          })
          .then((ok) => {
            if (ok) {
              setLocation("");
              setAlias("");
              setKey("");
            }
          });
      }}
    >
      <h3>Add connection</h3>
      <label>
        Location
        <input
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="https://github.com/<them>/<handle>-nntp2.git"
          required
        />
      </label>
      <div className="choices">
        <label>
          Alias <span className="muted small">(optional)</span>
          <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder="what you call them" />
        </label>
        <label>
          Their public key <span className="muted small">(optional)</span>
          <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="checked against their profile" />
        </label>
      </div>
      <div className="row">
        <button type="submit" disabled={props.busy}>
          {props.busy ? "Working…" : "Add connection"}
        </button>
      </div>
    </form>
  );
}

/** What the user must know about a connection they just added. */
function Added({ view, onClose }: { view: ConnectionView; onClose: () => void }) {
  const c = view.connection;
  return (
    <div className="panel added">
      <p>
        Added <strong>{c.alias ?? c.handle ?? c.publicKey.slice(0, 16)}</strong>. Their public key:
      </p>
      <pre>{c.publicKey}</pre>
      <p className="warning small">Check that this is the public key they gave you.</p>
      <p className="small">
        A connection is public once published: anyone who reads your profile can see whom you pull from. Nothing is
        published until you press "Publish".
      </p>
      <button className="secondary" onClick={onClose}>
        OK
      </button>
    </div>
  );
}

function ConnectionRow({ c, busy, onRemove }: { c: ConnectionView; busy: boolean; onRemove: () => void }) {
  const { connection, profile } = c;
  const [asking, setAsking] = useState(false);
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
      {asking ? (
        <div className="panel small">
          <p>
            Remove this connection from your profile and delete its copy? {DISCONNECTED}
          </p>
          <div className="row">
            <button disabled={busy} onClick={onRemove}>
              Disconnect
            </button>
            <button className="secondary" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button className="link small" onClick={() => setAsking(true)}>
          Disconnect
        </button>
      )}
    </li>
  );
}
