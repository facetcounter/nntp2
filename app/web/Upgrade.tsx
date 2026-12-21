/** Offers to bring your files forward, when the format has changed since they were signed. */
import { content, moveFocus } from "./focus.ts";
import { useAtOnce, usePublishState, useUpgrade } from "./queries.ts";
import { ErrorText } from "./ui/ErrorText.tsx";

export function Upgrade() {
  const { data: state } = usePublishState();
  const upgrade = useUpgrade();
  const atOnce = useAtOnce();
  if (state === undefined || state.older === 0) return null;
  return (
    <section className="card" role="status" aria-label="A newer format">
      <h2>Your content can move to the newest format</h2>
      <p>This is what changed since you signed it:</p>
      <ul>
        {state.upgrades.map((what) => (
          <li key={what}>{what}</li>
        ))}
      </ul>
      <p>Your files in an older format: {state.older.toLocaleString()}</p>
      <p>
        {atOnce
          ? "Your content still works as it is. An upgrade is published at once, and people who have not updated nntp2 cannot read it until they do."
          : "Your content still works as it is. After you upgrade and publish, people who have not updated nntp2 cannot read it until they do."}
      </p>
      <ErrorText error={upgrade.error} />
      <div className="row">
        <button
          onClick={({ currentTarget: button }) =>
            // Nothing here is left once it is done. `ErrorText` shows an error.
            void upgrade.mutateAsync().then(
              () => moveFocus(button, content()),
              () => undefined,
            )
          }
          disabled={upgrade.isPending}
        >
          Upgrade
        </button>
      </div>
    </section>
  );
}
