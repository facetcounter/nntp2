/** Offers to follow whoever shares the place where the user publishes. */
import { useState } from "react";
import { lineField } from "../../src/connectionline.ts";
import { sharerOf } from "../../src/placecode.ts";
import { AddConnection } from "./Connections.tsx";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { useConnections } from "./queries.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Dialog } from "./ui/Dialog.tsx";

/**
 * Nothing when it is not known who shares it, or when they are a connection
 * already. `by` is their `connection` line. Nothing is read at the address in it
 * until the user presses a button in the form. `top` gets the focus when the
 * button that opened the form goes.
 */
export function FollowSharer({ by, top }: { by: string; top: React.RefObject<HTMLElement | null> }) {
  const { data: list } = useConnections();
  const [adding, setAdding] = useState(false);
  const key = lineField(by, "key");
  const offers = key !== "" && list?.connections.every((c) => c.connection.publicKey !== key) === true;
  const close = () => setAdding(false);
  // The button goes once they are a connection, before or after the dialog has closed.
  useFocusAfter(`${offers} ${adding}`, () => moveFocus(null, top.current));
  return (
    <>
      {offers && (
        <Actions>
          <Act onClick={() => setAdding(true)}>Follow {sharerOf(by) ?? "whoever shares it"}</Act>
        </Actions>
      )}
      {adding && (
        <Dialog title="Add connection" onClose={close}>
          <AddConnection line={by} dismiss="Cancel" onDone={close} />
        </Dialog>
      )}
    </>
  );
}
