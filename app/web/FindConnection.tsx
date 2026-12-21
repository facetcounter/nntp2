import type { Found } from "../types.ts";
import { Troubleshoot } from "./Troubleshoot.tsx";
import { type FindBy, type FindTarget, useFindConnection } from "./useFindConnection.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

/** The words of the box for each way to say whom to find. */
const BY: Readonly<Record<FindBy, { readonly name: string; readonly placeholder: string }>> = {
  handle: { name: "GitHub handle", placeholder: "<them>" },
  url: { name: "URL", placeholder: "https://github.com/<them>/<handle>-nntp2" },
};

/**
 * Finds someone by their handle on GitHub or by an address, shows the profile
 * of each one found, and adds the one whose button is pressed. `start` is the
 * address that is in the box at first, and `expected` the public key that
 * whoever is there must have. While `saving`, nothing can be changed.
 */
export function FindConnection(
  props: FindTarget & { saving: boolean; start?: string; expected?: string; onAdd: (found: Found) => void },
) {
  const { saving, start, expected, onAdd, ...target } = props;
  const { text, setText, by, setBy, result, ...find } = useFindConnection(target, start);
  return (
    <form
      className="find"
      onSubmit={(e) => {
        e.preventDefault();
        find.start();
      }}
    >
      <div className="row kinds">
        {(Object.keys(BY) as FindBy[]).map((way) => (
          <button key={way} type="button" className="choose" aria-pressed={by === way} onClick={() => setBy(way)}>
            {BY[way].name}
          </button>
        ))}
      </div>
      <label>
        {BY[by].name}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={BY[by].placeholder}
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
      </div>
      {result !== undefined && result.found.length > 0 && (
        <ul className="found small">
          {result.found.map((f) => (
            <li key={f.location} className="card" data-testid="found">
              <FoundProfile found={f} expected={expected} saving={saving} onAdd={() => onAdd(f)} />
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

/**
 * The profile that was read at an address, with the button that adds them
 * beside it. Their whole public key is there to check, because pressing the
 * button publishes the connection.
 */
function FoundProfile(props: { found: Found; expected: string | undefined; saving: boolean; onAdd: () => void }) {
  const { found, expected, saving, onAdd } = props;
  const { publicKey, handle, bio, location, problem } = found;
  const other = publicKey !== undefined && expected !== undefined && expected !== "" && publicKey !== expected;
  return (
    <>
      <div className="row spread">
        <span>
          {publicKey !== undefined && <strong>{handle ?? "(no handle)"} </strong>}
          <code className="muted">{location}</code>
        </span>
        {publicKey !== undefined && problem === undefined && !other && (
          <button type="button" disabled={saving} onClick={onAdd}>
            {saving ? "Working…" : "Add and publish"}
          </button>
        )}
      </div>
      {bio !== undefined && <p className="text">{bio}</p>}
      {publicKey !== undefined && (
        <>
          <p className="muted">Check that this is the public key they gave you:</p>
          <pre data-testid="found-key">{publicKey}</pre>
        </>
      )}
      {other && <p className="warning">This is not the public key you were given for them, which is {expected}.</p>}
      {problem !== undefined && <p className="warning">{problem}</p>}
      {publicKey === undefined && <Troubleshoot who={location} />}
    </>
  );
}
