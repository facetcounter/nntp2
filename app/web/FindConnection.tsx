import { useId } from "react";
import type { Found } from "../types.ts";
import { ErrorText } from "./common.tsx";
import { Troubleshoot } from "./Troubleshoot.tsx";
import { type FindTarget, useFindConnection } from "./useFindConnection.ts";

/**
 * Finds someone by their username or an address, and fills in the rest.
 * `location` is the one filled in now, which is the one chosen. While `saving`,
 * nothing can be changed.
 */
export function FindConnection({ saving, ...props }: FindTarget & { saving: boolean }) {
  const { text, setText, result, choose, ...find } = useFindConnection(props);
  const group = useId();
  return (
    <form
      className="find"
      onSubmit={(e) => {
        e.preventDefault();
        find.start();
      }}
    >
      <label>
        GitHub address or username
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="https://github.com/<them>/<handle>-nntp2, or <them>"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          readOnly={saving}
          required
        />
      </label>
      <button type="submit" className="secondary" disabled={find.looking || saving}>
        {find.looking ? "Looking…" : "Find"}
      </button>
      <ErrorText error={find.error} />
      <div role="status" className="small">
        {result?.found.length === 0 && (
          <p className="warning">
            {result.account} has no repository on GitHub whose name ends in -nntp2. Theirs may have another name: ask
            them for its address.
          </p>
        )}
        {result !== undefined && result.found.length > 1 && <p>Choose who to add:</p>}
      </div>
      {result !== undefined && result.found.length > 0 && (
        <ul className="found small">
          {result.found.map((f) => (
            <li key={f.location} data-testid="found">
              {result.found.length > 1 ? (
                <label className="check">
                  <input
                    type="radio"
                    name={group}
                    checked={f.location === props.location}
                    disabled={saving}
                    onChange={() => choose(f)}
                  />
                  <FoundName found={f} />
                </label>
              ) : (
                <FoundName found={f} />
              )}
              {f.problem !== undefined && <p className="warning">{f.problem}</p>}
              {f.publicKey === undefined && <Troubleshoot who={f.location} />}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

function FoundName({ found }: { found: Found }) {
  return (
    <span>
      {found.publicKey !== undefined && <strong>{found.handle ?? "(no handle)"} </strong>}
      <code className="muted">{found.location}</code>
    </span>
  );
}
