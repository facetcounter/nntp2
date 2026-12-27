/** Offers to bring your files forward, when the format has changed since they were signed. */
import { content, moveFocus } from "./focus.ts";
import { useAtOnce, usePublishState, useUpgrade } from "./queries.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Section } from "./ui/Section.tsx";

export function Upgrade() {
  const { data: state } = usePublishState();
  const upgrade = useUpgrade();
  const atOnce = useAtOnce();
  if (state === undefined || state.older === 0) return null;
  return (
    <Section label="Your content can move to the newest format" role="status" aria-label="A newer format">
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
      <Actions>
        <Button
          onClick={({ currentTarget: button }) => {
            if (upgrade.isPending) return;
            // Nothing here is left once it is done. `ErrorText` shows an error.
            void upgrade.mutateAsync().then(
              () => moveFocus(button, content()),
              () => undefined,
            );
          }}
          aria-disabled={upgrade.isPending}
        >
          Upgrade
        </Button>
      </Actions>
    </Section>
  );
}
