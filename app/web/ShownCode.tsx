/** A new code for a place, which the page shows once. */
import { useLayoutEffect, useRef } from "react";
import type { GuestCode } from "../types.ts";
import { moveFocus } from "./focus.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Status } from "./ui/Status.tsx";
import { useCopy } from "./useCopy.ts";

/** Takes the focus when it appears, because the form that made the code goes. `onDone` must take it out. */
export function ShownCode({ made, onDone }: { made: GuestCode; onDone: () => void }) {
  const { result, copy } = useCopy(made.code);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => moveFocus(null, box.current), []);
  return (
    <div ref={box} role="group" aria-label="The code for your guest" tabIndex={-1}>
      <p>
        This is the code. It is a secret, and is not shown again. Send it to your guest in private, and to nobody else.
        They paste it where nntp2 asks &ldquo;Where should your posts be kept?&rdquo;
      </p>
      <p>
        <code>{made.code}</code>
      </p>
      {made.note !== undefined && <Status kind="waits">{made.note}</Status>}
      <Hint>
        It is for the folder <code>{made.folder}</code>, which people will read at <code>{made.address}</code>
      </Hint>
      <Actions>
        <Act onClick={copy}>Copy the code</Act>
        <Act onClick={onDone}>I have the code</Act>
      </Actions>
      <Notice kind={result === "failed" ? "failed" : "done"}>
        {result === "copied" && "Copied. Send it to your guest."}
        {result === "failed" && "The browser did not allow the copy. Select the code above and copy it."}
      </Notice>
    </div>
  );
}
