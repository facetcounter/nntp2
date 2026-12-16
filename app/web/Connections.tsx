import { useRef, useState } from "react";
import { readingAddress } from "../../src/githubaddress.ts";
import type { ConnectionView } from "../types.ts";
import { Dialog, ErrorText, Notice, when } from "./common.tsx";
import { FindConnection } from "./FindConnection.tsx";
import { moveFocus } from "./focus.ts";
import { GhostMark } from "./Ghost.tsx";
import { connectionName } from "./names.ts";
import { useConnect, useConnections, useConnectionsBusy, useDisconnect } from "./queries.ts";
import { Troubleshoot } from "./Troubleshoot.tsx";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useConnectionLine } from "./useConnectionLine.ts";

/** Shown after a disconnect. Matches `DISCONNECTED` in src/connections.ts. */
const DISCONNECTED =
  "Your profile listed this connection publicly while the line was there, and copies of that profile may remain.";

/** Your connections, which filter the feed when pressed, adding one, and the strays. */
export function ConnectionsBar({ filter }: { filter: ConnectionFilter }) {
  const { data: list, error } = useConnections();
  const [adding, setAdding] = useState(false);
  /** The public key of the connection whose details are open. */
  const [shown, setShown] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  /** The button that opened the details, which goes when its connection does. */
  const opener = useRef<HTMLButtonElement>(null);
  const details = list?.connections.find((c) => c.connection.publicKey === shown);

  return (
    <aside className="connections-bar" aria-label="Connections">
      <h2 ref={heading} tabIndex={-1}>
        Connections
      </h2>
      <ErrorText error={error} />
      <Notice>{notice}</Notice>
      {list !== undefined && list.connections.length === 0 && (
        <p className="muted small">No connections in your profile yet.</p>
      )}
      {list !== undefined && list.connections.length > 0 && (
        <ul className="connections">
          {list.connections.map((c) => (
            <ConnectionRow
              key={c.connection.publicKey}
              c={c}
              chosen={filter.chosen.some((f) => f.connection.publicKey === c.connection.publicKey)}
              onToggle={() => filter.toggle(c.connection.publicKey)}
              onDetails={(button) => {
                opener.current = button;
                setShown(c.connection.publicKey);
              }}
            />
          ))}
        </ul>
      )}
      <button className="small" aria-label="Add connection" onClick={() => setAdding(true)}>
        Add
      </button>
      {list !== undefined && list.strays.length > 0 && (
        <>
          <h3>Not in your profile</h3>
          <p className="muted small">
            These are in your connections folder, but no connection in your profile accounts for them. Nothing is read
            from them, and "Fetch" deletes them.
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
      {adding && <AddConnection onClose={() => setAdding(false)} />}
      {details && (
        <Details
          c={details}
          onClose={() => setShown(undefined)}
          onRemoved={() => {
            setNotice(
              `Removed ${details.dir} from your profile. ${DISCONNECTED} Nothing is published until you press "Publish".`,
            );
            moveFocus(opener.current, heading.current);
          }}
        />
      )}
    </aside>
  );
}

/** One connection: a button that filters the feed to it, its details, and its warnings. */
function ConnectionRow(props: {
  c: ConnectionView;
  chosen: boolean;
  onToggle: () => void;
  onDetails: (button: HTMLButtonElement) => void;
}) {
  const { c, chosen, onToggle, onDetails } = props;
  const name = connectionName(c);
  return (
    <li data-testid="connection-row">
      <div className="person">
        <button className="choose" aria-pressed={chosen} title="Show only threads they are part of" onClick={onToggle}>
          {name}
        </button>
        <GhostMark publicKey={c.connection.publicKey} name={name} />
        <button className="link" aria-label={`Details of ${name}`} onClick={(e) => onDetails(e.currentTarget)}>
          <span aria-hidden="true">⋯</span>
        </button>
      </div>
      {c.warnings.map((w) => (
        <p key={w} className="warning small">
          {w}
        </p>
      ))}
      {(c.unreachable || !c.cloned) && <Troubleshoot who={c.connection.publicKey} />}
    </li>
  );
}

/** Everything about one connection, and "Disconnect", which asks first. */
function Details({ c, onClose, onRemoved }: { c: ConnectionView; onClose: () => void; onRemoved: () => void }) {
  const { connection, profile } = c;
  const [asking, setAsking] = useState(false);
  const disconnect = useDisconnect();
  const busy = useConnectionsBusy();
  const name = connectionName(c);
  // The dialog closes at once, and `Operations` shows how it is going and any error.
  const remove = () => {
    void disconnect.mutateAsync(connection.publicKey).then(onRemoved, () => undefined);
    onClose();
  };
  if (asking) {
    return (
      <Dialog key="ask" title={`Disconnect from ${name}?`} onClose={onClose}>
        <p>Remove this connection from your profile and delete its copy? {DISCONNECTED}</p>
        <div className="row end">
          <button className="secondary" onClick={() => setAsking(false)}>
            Cancel
          </button>
          <button disabled={busy} onClick={remove}>
            Disconnect
          </button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog key="details" title={name} onClose={onClose}>
      {profile?.handle !== undefined && profile.handle !== name && (
        <p className="muted">Calls themselves {profile.handle}</p>
      )}
      {profile?.bio && <p>{profile.bio}</p>}
      {c.warnings.map((w) => (
        <p key={w} className="warning small">
          {w}
        </p>
      ))}
      <dl className="small">
        <dt>Public key</dt>
        <dd>
          <code>{connection.publicKey}</code>
        </dd>
        <dt>Location</dt>
        <dd>
          <code>{connection.location}</code>
        </dd>
        <dt>Type</dt>
        <dd>{connection.type}</dd>
        <dt>Last fetched</dt>
        <dd>{c.fetchedAt ? when(c.fetchedAt) : "Never"}</dd>
      </dl>
      <div className="row end">
        <button className="secondary" onClick={onClose}>
          Close
        </button>
        <button className="secondary" onClick={() => setAsking(true)}>
          Disconnect
        </button>
      </div>
    </Dialog>
  );
}

/**
 * The dialog that adds a connection, then shows their public key to check.
 * Finding someone fills in the boxes, and each can be changed by hand. `line`
 * is what is in them at first.
 */
export function AddConnection({ onClose, line: start }: { onClose: () => void; line?: string }) {
  const fields = useConnectionLine(start);
  const connect = useConnect();
  const { line, location, name, key, problem } = fields;
  // The new one is the last. Another can have the same location, with a key that is not the one just added.
  const added = connect.data?.connections.at(-1);
  if (added !== undefined) return <Added c={added} onClose={onClose} />;

  return (
    <Dialog key="form" title="Add connection" onClose={onClose}>
      <FindConnection
        location={location}
        onLocation={fields.setLocation}
        onFound={fields.fill}
        onLine={fields.setLine}
      />
      <form
        className="add-connection"
        onSubmit={(e) => {
          e.preventDefault();
          connect.mutate({
            location: readingAddress(location),
            ...(name ? { alias: name } : {}),
            ...(key ? { key } : {}),
          });
        }}
      >
        <label>
          Location
          <input
            value={location}
            onChange={(e) => fields.setLocation(e.target.value)}
            placeholder="https://github.com/<them>/<handle>-nntp2.git"
            required
          />
        </label>
        <div className="choices">
          <label>
            Display name <span className="muted small">(optional)</span>
            <input value={name} onChange={(e) => fields.setName(e.target.value)} placeholder="enter name here" />
          </label>
          <label>
            Their public key <span className="muted small">(optional)</span>
            <input
              value={key}
              onChange={(e) => fields.setKey(e.target.value)}
              placeholder="checked against their profile"
            />
          </label>
        </div>
        <p className="muted small">
          The display name is what you call them. It starts as their handle, and changing it changes nothing for them.
        </p>
        <label>
          Connection
          <textarea
            className="line"
            value={line}
            onChange={(e) => fields.setLine(e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder="connection: key=<public key> type=pull location=<git URL>"
          />
        </label>
        <p className="muted small">
          This line is what goes in your profile. If they sent you theirs, paste it here. The line and the boxes change
          each other.
        </p>
        <Notice className="warning">{problem}</Notice>
        <ErrorText error={connect.error} />
        {connect.error && location !== "" && <Troubleshoot who={location} />}
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={connect.isPending || problem !== undefined}>
            {connect.isPending ? "Working…" : "Add connection"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** What the user must know about a connection they just added. */
function Added({ c, onClose }: { c: ConnectionView; onClose: () => void }) {
  return (
    <Dialog key="added" title={`Added ${connectionName(c)}`} onClose={onClose}>
      <p>Their public key:</p>
      <pre data-testid="added-key">{c.connection.publicKey}</pre>
      <p className="warning small">Check that this is the public key they gave you.</p>
      <p className="small">
        A connection is public once published: anyone who reads your profile can see whom you pull from. Nothing is
        published until you press "Publish".
      </p>
      <div className="row end">
        <button onClick={onClose}>OK</button>
      </div>
    </Dialog>
  );
}
