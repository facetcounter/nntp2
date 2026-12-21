/** Offers to put your encryption key in your profile, when it was signed before there was one. */
import { PROFILE_PUBLIC } from "../../src/privacy.ts";
import type { Status } from "../types.ts";
import { content, moveFocus } from "./focus.ts";
import { useSetProfile } from "./queries.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";

export function Encryption({ status }: { status: Status }) {
  const profile = status.profile!;
  const save = useSetProfile();
  if (profile.encryptKey !== undefined) return null;
  return (
    <Section label="No one can write to you privately yet" role="status" aria-label="Private posts">
      <p>
        Your profile was signed before there were private posts, and has no encryption key for them. Sign it again to
        add one. Nothing else in it changes.
      </p>
      <Hint>{PROFILE_PUBLIC}</Hint>
      <ErrorText error={save.error} />
      <Actions>
        <Button
          onClick={({ currentTarget: button }) =>
            // Any signing adds the key. Nothing here is left once it is done. `ErrorText` shows an error.
            void save.mutateAsync({ bio: profile.bio }).then(
              () => moveFocus(button, content()),
              () => undefined,
            )
          }
          disabled={save.isPending}
        >
          Sign and publish my profile
        </Button>
      </Actions>
    </Section>
  );
}
