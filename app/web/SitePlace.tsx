/** The answer "Firebase Hosting" to where the posts are kept, as the first step of setting up and a move ask for it. */
import type { SignInOf } from "../types.ts";
import { useInit } from "./queries.ts";
import { SignIn } from "./SignIn.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";

/** The sign-in that the app uses. Another name is for the command line. */
export const SITE_KEY: SignInOf = { firebase: "FIREBASE" };

/** What to know before choosing it. */
export function SiteHint() {
  return (
    <Hint>
      nntp2 publishes to the default site of your project at Firebase, and makes nothing. The site must have nothing
      else on it, because a publish replaces all of it.
    </Hint>
  );
}

/** The form of the first step of setting up. `id` ties the box for the handle to it. */
export function SitePlace({ id, hidden }: { id: string; hidden: boolean }) {
  const init = useInit();
  return (
    <div hidden={hidden}>
      <p>
        Your posts are kept on this computer, and copied as plain files to a site at Firebase Hosting. You need no other
        account.
      </p>
      <SiteHint />
      <SignIn of={SITE_KEY} />
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          init.mutate({ firebase: true });
        }}
      >
        <ErrorText error={init.error} />
        <Actions>
          <Button type="submit" disabled={init.isPending}>
            {init.isPending ? "Setting up…" : "Set up"}
          </Button>
        </Actions>
      </form>
    </div>
  );
}
