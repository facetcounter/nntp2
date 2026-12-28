import type { Found } from "../types.ts";
import { Troubleshoot } from "./Troubleshoot.tsx";
import { type FindBy, type FindTarget, useFindConnection } from "./useFindConnection.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Status } from "./ui/Status.tsx";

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
  const { text, setText, by, setBy, box, result, ...find } = useFindConnection(target, start);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        find.start();
      }}
    >
      <Actions>
        {(Object.keys(BY) as FindBy[]).map((way) => (
          <Act key={way} aria-pressed={by === way} onClick={() => setBy(way)}>
            {BY[way].name}
          </Act>
        ))}
      </Actions>
      <Field label={BY[by].name}>
        {(control) => (
          <input
            {...control}
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={BY[by].placeholder}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            readOnly={saving}
            required
          />
        )}
      </Field>
      <Actions>
        <Button type="submit" busy={find.looking} waiting="Looking…" disabled={saving || text.trim() === ""}>
          Find
        </Button>
      </Actions>
      <ErrorText error={find.error} />
      <Notice kind="waits">
        {result?.found.length === 0 && (
          <>
            {result.account} has no repository on GitHub whose name ends in -nntp2. Theirs may have another name: ask
            them for its address.
          </>
        )}
      </Notice>
      {result !== undefined && result.found.length > 0 && (
        <Rows>
          {result.found.map((f) => (
            <FoundProfile key={f.location} found={f} expected={expected} saving={saving} onAdd={() => onAdd(f)} />
          ))}
        </Rows>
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
    <Row
      data-testid="found"
      start={
        <>
          {publicKey !== undefined && <strong>{handle ?? "(no handle)"} </strong>}
          <code>{location}</code>
        </>
      }
      end={
        publicKey !== undefined &&
        problem === undefined &&
        !other && (
          <Button busy={saving} waiting="Working…" onClick={onAdd}>
            Add and publish
          </Button>
        )
      }
    >
      {bio !== undefined && <p>{bio}</p>}
      {publicKey !== undefined && (
        <>
          <Hint>Check that this is the public key they gave you:</Hint>
          <pre data-testid="found-key">{publicKey}</pre>
        </>
      )}
      {other && <Status kind="failed">This is not the public key you were given for them, which is {expected}.</Status>}
      {problem !== undefined && <Status kind="waits">{problem}</Status>}
      {publicKey === undefined && <Troubleshoot who={location} />}
    </Row>
  );
}
