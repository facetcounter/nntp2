import { Dialog } from "./common.tsx";
import type { useToldOnce } from "./useToldOnce.ts";

/** What `useToldOnce` keeps under, once the user knows what reading a ghost tells. */
export const TOLD = "told-about-ghosts";

/** Says, before the first time, whom reading a ghost's repository tells. */
export function TellHost({ asking, go, cancel }: ReturnType<typeof useToldOnce>) {
  if (!asking) return null;
  return (
    <Dialog title="Read people you do not follow?" onClose={cancel}>
      <p>
        This copies public repositories of people you do not follow. Whoever hosts one, such as GitHub, can see that
        someone at your address read it, as when you fetch a connection.
      </p>
      <p className="muted small">You are asked only this once in this browser.</p>
      <div className="row end">
        <button className="secondary" onClick={cancel}>
          Cancel
        </button>
        <button onClick={go}>Read them</button>
      </div>
    </Dialog>
  );
}
