import { useState } from "react";
import { readingAddress } from "../../src/githubaddress.ts";
import type { ConnectionView } from "../types.ts";
import { Dialog, ErrorText, Notice, when } from "./common.tsx";
import { FindConnection } from "./FindConnection.tsx";
import { GhostMark } from "./Ghost.tsx";
import { connectionName } from "./names.ts";
import { useConnect, useConnections, useConnectionsBusy, useDisconnect } from "./queries.ts";
import { Troubleshoot } from "./Troubleshoot.tsx";
import { useConnectionDialog } from "./useConnectionDialog.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useConnectionLine } from "./useConnectionLine.ts";
import { ADD_CONNECTION, testConnection } from "./usePage.ts";

/** Shown after a connection is removed. Matches `DISCONNECTED` in src/connections.ts. */
const DISCONNECTED =
  "Your profile listed this connection publicly while the line was there, and copies of that profile may remain.";

/** Your connections, which filter the feed when pressed, the way to add one, and the strays. */
export function ConnectionsBar({ filter }: { filter: ConnectionFilter }) {
  const { data: list, error } = useConnections();
  const { heading, removed, open, shown } = useConnectionDialog(list?.connections);

  return (
    <aside className="connections-bar" aria-label="Connections">
      <h2 ref={heading} tabIndex={-1}>
        Connections
      </h2>
      <ErrorText error={error} />
      <Notice>{removed !== undefined && removedText(removed)}</Notice>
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
              onDetails={(button) => open(c, "details", button)}
            />
          ))}
        </ul>
      )}
      <a className="add" href={ADD_CONNECTION} aria-label="Add connection">
        Add
      </a>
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
      {shown && <ConnectionDialog {...shown} />}
    </aside>
  );
}

/** What to say once the connection whose copy is `dir` is removed. */
export const removedText = (dir: string): string =>
  `Removed ${dir} from your profile. ${DISCONNECTED} Nothing is published until you press "Publish".`;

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
      {(c.unreachable || !c.cloned) && (
        <a className="small" href={testConnection(c.connection.publicKey)} aria-label={`Troubleshoot ${name}`}>
          Troubleshoot
        </a>
      )}
    </li>
  );
}

/** Everything about one connection, and "Remove", which asks first. With `start` as "remove", it is only the question. */
export function ConnectionDialog(props: {
  c: ConnectionView;
  start: "details" | "remove";
  onClose: () => void;
  onRemoved: () => void;
}) {
  const { c, start, onClose, onRemoved } = props;
  const { connection, profile } = c;
  const [asking, setAsking] = useState(start === "remove");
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
      <Dialog key="ask" title={`Remove ${name} from your connections?`} onClose={onClose}>
        <p>This takes the connection out of your profile and deletes its copy. {DISCONNECTED}</p>
        <div className="row end">
          <button className="secondary" onClick={() => (start === "remove" ? onClose() : setAsking(false))}>
            Cancel
          </button>
          <button disabled={busy} onClick={remove}>
            Remove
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
          Remove
        </button>
      </div>
    </Dialog>
  );
}

/**
/**
 * The form that adds a connection, then shows their public key to check.
 * Finding someone fills in the boxes, and each can be changed by hand. `line`
 * is what is in them at first. `onDone` is called when nothing in it is wanted
 * any more, and `dismiss` is what the button for that says.
 */
export function AddConnection(props: { onDone: () => void; line?: string; dismiss?: string }) {
  const { onDone, line: start, dismiss = "Clear" } = props;
  const fields = useConnectionLine(start);
  const connect = useConnect();
  const { line, location, name, key, problem } = fields;
  // The new one is the last. Another can have the same location, with a key that is not the one just added.
  const added = connect.data?.connections.at(-1);
  // It empties once they are added, so nothing may be typed in it until then.
  const saving = connect.isPending || added !== undefined;

  return (
    <>
      <FindConnection
        saving={saving}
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
            readOnly={saving}
            required
          />
        </label>
        <div className="choices">
          <label>
            Display name <span className="muted small">(optional)</span>
            <input
              value={name}
              onChange={(e) => fields.setName(e.target.value)}
              placeholder="enter name here"
              readOnly={saving}
            />
          </label>
          <label>
            Their public key <span className="muted small">(optional)</span>
            <input
              value={key}
              onChange={(e) => fields.setKey(e.target.value)}
              placeholder="checked against their profile"
              readOnly={saving}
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
            readOnly={saving}
            placeholder="connection: key=<public key> type=pull location=<git URL>"
          />
        </label>
        <p className="muted small">
          This line is what goes in your profile. If they sent you theirs, paste it here. The line and the boxes change
          each other.
        </p>
        <Notice className="warning">{problem}</Notice>
        <ErrorText error={connect.error} />
        {connect.error && location !== "" && <Troubleshoot key={location} who={location} />}
        <div className="row end">
          <button type="button" className="secondary" disabled={saving} onClick={onDone}>
            {dismiss}
          </button>
          <button type="submit" disabled={saving || problem !== undefined}>
            {connect.isPending ? "Working…" : "Add connection"}
          </button>
        </div>
      </form>
      {added !== undefined && <Added c={added} onClose={onDone} />}
    </>
  );
}

/** What the user must know about a connection they just added. */
function Added({ c, onClose }: { c: ConnectionView; onClose: () => void }) {
  return (
    <Dialog title={`Added ${connectionName(c)}`} onClose={onClose}>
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
