/** The page about the people you read: a test of each, and the form that adds one. */
import { useEffect, useRef, useState } from "react";
import { trustOf } from "../../src/profile.ts";
import { SHORT } from "../../src/trust.ts";
import type { ConnectionView } from "../types.ts";
import { AddConnection, ConnectionDialog, removedText } from "./Connections.tsx";
import { canFollow, Follow } from "./Follow.tsx";
import { moveFocus } from "./focus.ts";
import { connectionName } from "./names.ts";
import { useConnections } from "./queries.ts";
import { Checks, stopped } from "./Troubleshoot.tsx";
import { useConnectionDialog } from "./useConnectionDialog.ts";
import { takeAsked, useAskedOfConnections } from "./usePage.ts";
import { useTests } from "./useTests.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Table } from "./ui/Table.tsx";
import { Time } from "./ui/Time.tsx";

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
    <Section
      label="Your connections"
      heading={heading}
      actions={
        list.length > 0 && (
          <Act
            aria-disabled={tests.busy}
            onClick={() => {
              if (!tests.busy) void tests.testAll();
            }}
          >
            Test all
          </Act>
        )
      }
    >
      <Hint>
        The people you read. A test looks at everything that fetching from someone needs, and says what to do about what
        is wrong. It changes nothing.
      </Hint>
      <ErrorText error={error} />
      <Notice>{removed !== undefined && removedText(removed)}</Notice>
      {data !== undefined && list.length === 0 && <Meta>No connections in your profile yet.</Meta>}
      {list.length > 0 && (
        <Table ref={table}>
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
        </Table>
      )}
      {shown && <ConnectionDialog {...shown} />}
    </Section>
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
          {name}
        </th>
        <td>{trust === undefined ? "" : SHORT[trust]}</td>
        <td>
          <code>{location}</code>
        </td>
        <td>{c.fetchedAt ? <Time at={c.fetchedAt} /> : "Never"}</td>
        <td>
          <div role="status">
            {(running || result !== undefined) && <span className="unseen">{name}: </span>}
            {running && "Testing…"}
            {result !== undefined && (stopped(result) ? "Something stops a fetch." : "Nothing stops a fetch.")}
          </div>
          <ErrorText error={error} />
          {result !== undefined && (
            <Act aria-expanded={open} aria-label={`Checks of ${name}`} onClick={() => tests.show(publicKey, !open)}>
              Checks
            </Act>
          )}
        </td>
        <td>
          <Actions>
            <Act
              aria-label={`Test ${name}`}
              aria-disabled={tests.busy}
              onClick={() => {
                if (!tests.busy) void tests.test(publicKey);
              }}
            >
              Test
            </Act>
            <Act aria-label={`Remove ${name}`} onClick={(e) => onOpen(c, "remove", e.currentTarget)}>
              Remove
            </Act>
            <Act aria-label={`Details of ${name}`} onClick={(e) => onOpen(c, "details", e.currentTarget)}>
              <span aria-hidden="true">⋯</span>
            </Act>
          </Actions>
        </td>
      </tr>
      {(c.warnings.length > 0 || checks !== undefined || canFollow(c)) && (
        <tr className="under">
          <td colSpan={COLUMNS}>
            <div>
              {c.warnings.map((w) => (
                <Status key={w} kind="waits">
                  {w}
                </Status>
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
    <Section label="Add a connection" heading={heading}>
      <div ref={form}>
        <AddConnection key={done} onDone={() => setDone((n) => n + 1)} />
      </div>
    </Section>
  );
}
