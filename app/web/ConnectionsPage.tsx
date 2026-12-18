/** The page about the people you read: a test of each, and the form that adds one. */
import { useEffect, useRef, useState } from "react";
import { trustOf } from "../../src/profile.ts";
import { SHORT } from "../../src/trust.ts";
import type { ConnectionView } from "../types.ts";
import { ErrorText, Notice, when } from "./common.tsx";
import { AddConnection, ConnectionDialog, removedText } from "./Connections.tsx";
import { canFollow, Follow } from "./Follow.tsx";
import { moveFocus } from "./focus.ts";
import { GhostMark } from "./Ghost.tsx";
import { connectionName } from "./names.ts";
import { useConnections } from "./queries.ts";
import { Checks, stopped } from "./Troubleshoot.tsx";
import { useConnectionDialog } from "./useConnectionDialog.ts";
import { PAGES, takeAsked, useAskedOfConnections } from "./usePage.ts";
import { useTests } from "./useTests.ts";

export function ConnectionsPage() {
  return (
    <>
      <YourConnections />
      <AddOne />
    </>
  );
}

const COLUMNS = 6;

function YourConnections() {
  const { data, error } = useConnections();
  const list = data?.connections ?? [];
  const tests = useTests(list);
  const { heading, removed, open, shown } = useConnectionDialog(list);
  const asked = useAskedOfConnections();
  const table = useRef<HTMLTableElement>(null);
  const [key, see] = asked?.split("/") ?? [];
  const wanted = list.find((c) => c.connection.publicKey === key)?.connection.publicKey;
  // "Troubleshoot" and the mark beside a connection are links to here, so the address says what the user pressed.
  useEffect(() => {
    if (wanted === undefined || !takeAsked(see === undefined ? wanted : `${wanted}/${see}`)) return;
    table.current?.querySelector<HTMLElement>(`[data-key="${wanted}"]`)?.focus();
    if (see === undefined) void tests.test(wanted);
  }, [wanted, see, tests]);

  return (
    <section className="card">
      <p className="small">
        <a href={PAGES.feed}>Back to the feed</a>
      </p>
      <h2 ref={heading} tabIndex={-1}>
        Your connections
      </h2>
      <p className="muted small">
        The people you read. A test looks at everything that fetching from someone needs, and says what to do about what
        is wrong. It changes nothing.
      </p>
      <ErrorText error={error} />
      <Notice>{removed !== undefined && removedText(removed)}</Notice>
      {data !== undefined && list.length === 0 && <p className="muted">No connections in your profile yet.</p>}
      {list.length > 0 && (
        <>
          <button
            className="secondary small"
            aria-disabled={tests.busy}
            onClick={() => {
              if (!tests.busy) void tests.testAll();
            }}
          >
            Test all
          </button>
          <div className="your-connections">
            <table ref={table} className="small">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Trust</th>
                  <th scope="col">Address</th>
                  <th scope="col">Last fetched</th>
                  <th scope="col">Result</th>
                  <th scope="col">
                    <span className="unseen">Actions</span>
                  </th>
                </tr>
              </thead>
              {list.map((c) => (
                <Entry key={c.connection.publicKey} c={c} tests={tests} onOpen={open} />
              ))}
            </table>
          </div>
        </>
      )}
      {shown && <ConnectionDialog {...shown} />}
    </section>
  );
}

/** One connection, with its warnings and its checks in a row of their own under it. */
function Entry(props: {
  c: ConnectionView;
  tests: ReturnType<typeof useTests>;
  onOpen: ReturnType<typeof useConnectionDialog>["open"];
}) {
  const { c, tests, onOpen } = props;
  const { publicKey, location } = c.connection;
  const { running, result, error, open } = tests.of(c);
  const name = connectionName(c);
  const trust = trustOf(c.connection);
  const checks = open ? result : undefined;
  return (
    <tbody data-testid="connection-entry">
      <tr>
        <th scope="row" tabIndex={-1} data-key={publicKey}>
          {name} <GhostMark publicKey={publicKey} name={name} />
        </th>
        <td>{trust === undefined ? "" : SHORT[trust]}</td>
        <td>
          <code>{location}</code>
        </td>
        <td>{c.fetchedAt ? when(c.fetchedAt) : "Never"}</td>
        <td>
          <div role="status">
            {(running || result !== undefined) && <span className="unseen">{name}: </span>}
            {running && "Testing…"}
            {result !== undefined && (stopped(result) ? "Something stops a fetch." : "Nothing stops a fetch.")}
          </div>
          <ErrorText error={error} />
          {result !== undefined && (
            <button
              className="link small"
              aria-expanded={open}
              aria-label={`Checks of ${name}`}
              onClick={() => tests.show(publicKey, !open)}
            >
              Checks
            </button>
          )}
        </td>
        <td>
          <div className="actions">
            <button
              className="secondary small"
              aria-label={`Test ${name}`}
              aria-disabled={tests.busy}
              onClick={() => {
                if (!tests.busy) void tests.test(publicKey);
              }}
            >
              Test
            </button>
            <button
              className="secondary small"
              aria-label={`Remove ${name}`}
              onClick={(e) => onOpen(c, "remove", e.currentTarget)}
            >
              Remove
            </button>
            <button
              className="link"
              aria-label={`Details of ${name}`}
              onClick={(e) => onOpen(c, "details", e.currentTarget)}
            >
              <span aria-hidden="true">⋯</span>
            </button>
          </div>
        </td>
      </tr>
      {(c.warnings.length > 0 || checks !== undefined || canFollow(c)) && (
        <tr className="under">
          <td colSpan={COLUMNS}>
            <div>
              {c.warnings.map((w) => (
                <p key={w} className="warning">
                  {w}
                </p>
              ))}
              <Follow c={c} />
              {checks !== undefined && <Checks tested={checks} />}
            </div>
          </td>
        </tr>
      )}
    </tbody>
  );
}

/** The form, which starts empty again when the user is done with what is in it. */
function AddOne() {
  const [done, setDone] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const asked = useAskedOfConnections();
  useEffect(() => {
    if (asked === "add" && takeAsked("add")) form.current?.querySelector("input")?.focus();
  }, [asked]);
  // The button that was pressed went with the old form.
  useEffect(() => {
    if (done > 0) moveFocus(null, heading.current);
  }, [done]);
  return (
    <section className="card">
      <h2 ref={heading} tabIndex={-1}>
        Add a connection
      </h2>
      <div ref={form}>
        <AddConnection key={done} onDone={() => setDone((n) => n + 1)} />
      </div>
    </section>
  );
}
