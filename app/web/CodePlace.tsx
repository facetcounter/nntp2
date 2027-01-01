/** Publishing in a place that someone shares: the answer "I have a code from someone" to where the posts are kept, and a new code for such a place. */
import { useLayoutEffect, useState } from "react";
import { sameAddress } from "../../src/githubaddress.ts";
import { MOVE_NOTE } from "../../src/moving.ts";
import { sharedPlaceNote } from "../../src/placecode.ts";
import type { Status as You } from "../types.ts";
import { usePanelFocus } from "./focus.ts";
import { SecretBox } from "./SignIn.tsx";
import { CheckList } from "./Troubleshoot.tsx";
import { useCode } from "./useCode.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";

/** What becomes of the code. */
function Kept() {
  return (
    <Hint>
      The key in it is kept in <code>.env</code> on this computer, for every user that runs from this checkout. This
      page does not show it again.
    </Hint>
  );
}

/** The steps that are done, which are read out as they come. */
function Steps({ checks }: Pick<ReturnType<typeof useCode>, "checks">) {
  return <div role="status">{checks !== undefined && <CheckList checks={checks} />}</div>;
}

/**
 * Asks for the code, and does the rest. `id` ties the box for the handle to it,
 * where there is one. With `moves` the user has a place already.
 */
export function CodePlace({ id, hidden, moves = false }: { id: string; hidden: boolean; moves?: boolean }) {
  const { form, box, code, setCode, error, isPending, checks, submit } = useCode();
  return (
    <div hidden={hidden}>
      <p>
        Your posts are kept on this computer, and copied as plain files to a place that someone you know shares with
        you. You need no account anywhere. They pay for the place, can see who fetches your files, and can remove them.
      </p>
      <form
        id={id}
        ref={form}
        aria-label="Publish with a code"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <SecretBox label="Code for the place" box={box} value={code} onChange={setCode} readOnly={isPending} />
        <Hint>It is one line of text, which they make with nntp2 and send to you alone.</Hint>
        <Kept />
        <ErrorText error={error} />
        <Actions>
          <Button type="submit" busy={isPending} waiting="Trying the code…" disabled={code.trim() === ""}>
            {moves ? "Use the code, move and publish" : "Use the code"}
          </Button>
        </Actions>
      </form>
      <Steps checks={checks} />
    </div>
  );
}

/** Whether a code for `address` would move the user: it is for no place that they have. During a move the server refuses a third. */
function wouldMove({ location, profile, moving }: You, address: string): boolean {
  if (moving !== undefined) return false;
  const says = profile?.location ?? location;
  return ![location, says].every((one) => one !== undefined && sameAddress(one, address));
}

/**
 * Takes a new code for a place that someone shares, in place of the form for a
 * key. With `ofOldPlace` it is about the one that the user moves away from.
 */
export function NewCode({ status, ofOldPlace = false }: { status: You; ofOldPlace?: boolean }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  // The form gives the focus to its box itself.
  const { opener } = usePanelFocus(open);
  const close = () => setOpen(false);
  return (
    <div>
      {open ? (
        <NewCodeForm
          status={status}
          onClose={close}
          onDone={() => {
            setDone(true);
            close();
          }}
        />
      ) : (
        <Actions>
          <Act
            ref={opener}
            onClick={() => {
              setDone(false);
              setOpen(true);
            }}
          >
            {ofOldPlace ? "Give a new code for the old place" : "Give a new code"}
          </Act>
        </Actions>
      )}
      <Notice>{done && "nntp2 has the new code."}</Notice>
    </div>
  );
}

/** Goes when it closes, and what was typed in it too. */
function NewCodeForm({ status, onClose, onDone }: { status: You; onClose: () => void; onDone: () => void }) {
  const asksFor = (address: string) => wouldMove(status, address);
  const { form, box, code, setCode, error, isPending, checks, asking, ...answer } = useCode({ asksFor, onDone });
  useLayoutEffect(() => box.current?.focus(), [box]);
  return (
    <>
      <form
        ref={form}
        aria-label="Use the new code"
        onSubmit={(e) => {
          e.preventDefault();
          answer.submit();
        }}
      >
        <Hint>
          {status.moving === undefined
            ? "When the place no longer takes your code, ask the one who shares it for a new one. It changes only how nntp2 signs in. A code for another place moves you there, and you are asked first."
            : "When a place no longer takes your code, ask the one who shares it for a new one. It changes only how nntp2 signs in, and can be for your new place or for your old one."}
        </Hint>
        <SecretBox label="New code for the place" box={box} value={code} onChange={setCode} readOnly={isPending} />
        <Kept />
        <ErrorText error={error} />
        <Actions>
          <Act type="submit" busy={isPending} disabled={code.trim() === ""}>
            Use the new code
          </Act>
          <Act onClick={onClose} disabled={isPending}>
            Cancel
          </Act>
        </Actions>
      </form>
      <Steps checks={checks} />
      {asking !== undefined && (
        <Dialog title="Move to another place?" onClose={answer.no}>
          <p>
            This code is for another place than the one you have: <code>{asking.address}</code>
          </p>
          <p>{sharedPlaceNote(asking.by ?? "")}</p>
          <p>{MOVE_NOTE}</p>
          <Actions>
            {/* It has the focus, so a second Enter moves nothing. */}
            <Act onClick={answer.no} ref={(button) => button?.setAttribute("autofocus", "")}>
              Cancel
            </Act>
            <Button onClick={answer.yes}>Move and publish</Button>
          </Actions>
        </Dialog>
      )}
    </>
  );
}
