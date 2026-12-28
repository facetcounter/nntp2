import { useState } from "react";
import { lineField } from "../../src/connectionline.ts";
import { CONNECTION_PUBLIC } from "../../src/privacy.ts";
import type { ConnectionView } from "../types.ts";
import { when } from "./common.tsx";
import { FetchBar } from "./Fetch.tsx";
import { FindConnection } from "./FindConnection.tsx";
import { GhostMark } from "./Ghost.tsx";
import { Known, TrustForm } from "./ConnectionDetails.tsx";
import { ChangeAddress } from "./Follow.tsx";
import { connectionName } from "./names.ts";
import { useConnections, useConnectionsBusy, useDisconnect } from "./queries.ts";
import { Troubleshoot } from "./Troubleshoot.tsx";
import { ChooseTrust } from "./Trust.tsx";
import { useAddConnection } from "./useAddConnection.ts";
import { useConnectionDialog } from "./useConnectionDialog.ts";
import type { ConnectionFilter } from "./useConnectionFilter.ts";
import { useMarks } from "./useMarks.ts";
import { ADD_CONNECTION, PAGES, seeConnection, testConnection, usePage } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { KeyValue, Pair } from "./ui/KeyValue.tsx";
import { Meta } from "./ui/Meta.tsx";
import { NewMark } from "./ui/NewMark.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** Shown after a connection is removed. Matches `DISCONNECTED` in src/connections.ts. */
const DISCONNECTED =
  "Your profile listed this connection publicly while the line was there, and copies of that profile may remain.";

/** Fetching, and under it your connections, which filter the feed when pressed, the way to add one, and the strays. */
export function ConnectionsBar({ filter }: { filter: ConnectionFilter }) {
  const { data: list, error } = useConnections();
  const { heading, removed, open, shown } = useConnectionDialog(list?.connections);
  const page = usePage();
  const marks = useMarks(page);

  return (
    <aside className="connections-bar" aria-label="Connections">
      <FetchBar />
      <div className="connections">
        <Section
          // The heading is the way to the page of connections, which opens beside this and leaves the tabs as they are.
          label={
            <a href={PAGES.connections} aria-current={page === "connections" ? "page" : undefined}>
              Connections
              {marks.has("connections") && <NewMark />}
            </a>
          }
          heading={heading}
          actions={
            <Act href={ADD_CONNECTION} aria-label="Add connection">
              Add
            </Act>
          }
        >
          <ErrorText error={error} />
          <Notice kind="done">{removed !== undefined && removedText(removed)}</Notice>
          {list !== undefined && list.connections.length === 0 && <Meta>No connections in your profile yet.</Meta>}
          {list !== undefined && list.connections.length > 0 && (
            <Rows>
              {list.connections.map((c) => (
                <ConnectionRow
                  key={c.connection.publicKey}
                  c={c}
                  chosen={filter.chosen.some((f) => f.connection.publicKey === c.connection.publicKey)}
                  onToggle={() => filter.toggle(c.connection.publicKey)}
                  onDetails={(button) => open(c, "details", button)}
                />
              ))}
            </Rows>
          )}
        </Section>
        {list !== undefined && list.strays.length > 0 && (
          <Section label="Not in your profile" level={3}>
            <p>
              These are in your connections folder, but no connection in your profile accounts for them. Nothing is read
              from them, and "Fetch" deletes them.
            </p>
            <Rows>
              {list.strays.map((s) => (
                <Row key={s} start={<code>{s}</code>} />
              ))}
            </Rows>
          </Section>
        )}
        {shown && <ConnectionDialog {...shown} />}
      </div>
    </aside>
  );
}

/** What to say once the connection whose copy is `dir` is removed. */
export const removedText = (dir: string): string => `Removed ${dir} from your profile. ${DISCONNECTED}`;

/** Why a connection waits for the user to do something, in a sentence, or undefined when it does not. */
export function needsYou(c: ConnectionView): string | undefined {
  const name = connectionName(c);
  if (c.moved !== undefined) return `${name} has moved: see what to do`;
  if (c.unreachable) return `${name} could not be reached: see what to do`;
  return c.cloned ? undefined : `${name} has not been fetched: see what to do`;
}

/** A mark beside the name of a connection that waits for the user, which leads to it on the page of connections. */
function NeedsYou({ c }: { c: ConnectionView }) {
  const label = needsYou(c);
  if (label === undefined) return null;
  return (
    <a className="needs-you" href={seeConnection(c.connection.publicKey)} aria-label={label} title={label}>
      <span aria-hidden="true">!</span>
    </a>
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
    <Row
      data-testid="connection-row"
      start={
        <Act aria-pressed={chosen} title="Show only threads they are part of" onClick={onToggle}>
          {name}
        </Act>
      }
      end={
        <Actions>
          <NeedsYou c={c} />
          <GhostMark publicKey={c.connection.publicKey} name={name} />
          <Act aria-label={`Details of ${name}`} onClick={(e) => onDetails(e.currentTarget)}>
            <span aria-hidden="true">⋯</span>
          </Act>
        </Actions>
      }
    >
      {c.warnings.map((w) => (
        <Status key={w} kind="waits">
          {w}
        </Status>
      ))}
      {(c.unreachable || !c.cloned) && (
        <Act href={testConnection(c.connection.publicKey)} aria-label={`Troubleshoot ${name}`}>
          Troubleshoot
        </Act>
      )}
    </Row>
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
        <Actions>
          <Act onClick={() => (start === "remove" ? onClose() : setAsking(false))}>Cancel</Act>
          <Button danger disabled={busy} onClick={remove}>
            Remove and publish
          </Button>
        </Actions>
      </Dialog>
    );
  }
  return (
    <Dialog key="details" title={name} onClose={onClose}>
      {profile?.handle !== undefined && profile.handle !== name && <Meta>Calls themselves {profile.handle}</Meta>}
      {profile?.bio && <p>{profile.bio}</p>}
      {c.warnings.map((w) => (
        <Status key={w} kind="waits">
          {w}
        </Status>
      ))}
      <Known c={c} />
      <TrustForm c={c} />
      <KeyValue>
        <Pair name="Public key">
          <code>{connection.publicKey}</code>
        </Pair>
        <Pair name="Location">
          <code>{connection.location}</code>
        </Pair>
        <Pair name="Type">{connection.type}</Pair>
        <Pair name="Last fetched">{c.fetchedAt ? when(c.fetchedAt) : "Never"}</Pair>
      </KeyValue>
      <ChangeAddress c={c} />
      <Actions>
        <Act onClick={onClose}>Close</Act>
        <Act onClick={() => setAsking(true)}>Remove</Act>
      </Actions>
    </Dialog>
  );
}

/**
 * Adds a connection. Finding someone by their handle on GitHub or an address
 * shows their profile, with a button that adds them. "More options" has the
 * boxes for everything else, which finding fills in and which can be changed
 * by hand: there, they are added once the form shows their public key to
 * check. `line` is what is in the boxes at first, and its address is in the
 * box that finds. `onDone` is called when they are added, or when
 * the user presses the button that says `dismiss`.
 */
export function AddConnection(props: { onDone: () => void; line?: string; dismiss?: string }) {
  const { onDone, line: start, dismiss = "Clear" } = props;
  const { fields, hasKey, looking, saving, error, submit, ...adding } = useAddConnection(start, onDone);
  const { line, location, name, key, problem } = fields;

  return (
    <>
      <FindConnection
        saving={saving}
        location={location}
        onLocation={fields.setLocation}
        onFound={fields.fill}
        onLine={fields.setLine}
        onAdd={adding.add}
        {...(start === undefined ? {} : { start: lineField(start, "location"), expected: lineField(start, "key") })}
      />
      <p>{CONNECTION_PUBLIC}</p>
      <ErrorText error={error} />
      <Notice kind="waits">{adding.problem}</Notice>
      {(error !== null || (adding.problem !== undefined && !hasKey)) && location !== "" && (
        <Troubleshoot key={location} who={location} />
      )}
      <details data-testid="more-options">
        <summary>More options</summary>
        <form
          className="add-connection"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field label="Location">
            {(control) => (
              <input
                {...control}
                value={location}
                onChange={(e) => fields.setLocation(e.target.value)}
                placeholder="https://github.com/<them>/<handle>-nntp2.git"
                readOnly={saving}
                required
              />
            )}
          </Field>
          <Field
            label="Display name (optional)"
            hint="The display name is what you call them. It starts as their handle, and changing it changes nothing for them."
          >
            {(control) => (
              <input
                {...control}
                value={name}
                onChange={(e) => fields.setName(e.target.value)}
                placeholder="enter name here"
                readOnly={saving}
              />
            )}
          </Field>
          <Field label="Their public key (optional)">
            {(control) => (
              <input
                {...control}
                value={key}
                onChange={(e) => fields.setKey(e.target.value)}
                placeholder="read from their profile"
                readOnly={saving}
              />
            )}
          </Field>
          <ChooseTrust value={fields.trust} onChange={fields.setTrust} disabled={saving} />
          <Field
            label="Connection"
            hint="This line is what goes in your profile. If they sent you theirs, paste it here. The line and the boxes change each other."
          >
            {(control) => (
              <textarea
                {...control}
                value={line}
                onChange={(e) => fields.setLine(e.target.value)}
                rows={3}
                spellCheck={false}
                readOnly={saving}
                placeholder="connection: key=<public key> type=pull location=<git URL>"
              />
            )}
          </Field>
          <Notice kind="waits">{problem}</Notice>
          {/* In the page before there is a key, so that it is read out once it is found. */}
          <div role="status">
            {hasKey && problem === undefined && (
              <>
                <Status kind="waits">Check that this is the public key they gave you:</Status>
                <pre data-testid="key-to-check">{key}</pre>
              </>
            )}
          </div>
          <Actions>
            <Button type="submit" disabled={saving || looking || problem !== undefined}>
              {saving || looking ? "Working…" : hasKey ? "Add and publish" : "Show their public key"}
            </Button>
          </Actions>
        </form>
      </details>
      <Actions>
        <Act disabled={saving} onClick={onDone}>
          {dismiss}
        </Act>
      </Actions>
    </>
  );
}
