/** The preferences page: how the app behaves, when it publishes, and how large a private image is. */
import { Questions } from "./AskFirst.tsx";
import { Look } from "./Look.tsx";
import { PrivateImageSize } from "./PrivateImageSize.tsx";
import { useMemory } from "./queries.ts";
import { WhenPulled } from "./PullToFetch.tsx";
import { PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { WhenToPublish } from "./WhenToPublish.tsx";

/** `ready` is whether the user is set up. Before that, what belongs to an identity is left out. */
export function Preferences({ ready }: { ready: boolean }) {
  const { data: memory, error } = useMemory();
  return (
    <>
      {!ready && <Act href={PAGES.profile}>Back to setting up</Act>}
      <Section label="Settings">
        <Hint>
          {ready
            ? "A change takes effect at once. Your choices are in your private memory, a file in your repository that only you can open, and go out with your next publish. When to publish, and the largest image in a private post, are kept on this computer."
            : "A change takes effect at once. This browser keeps your choices until you are set up."}
        </Hint>
        <ErrorText error={error} />
        {memory?.problem !== undefined && <Status kind="waits">{memory.problem}</Status>}
        <Look />
        {ready && (
          <>
            <Section label="Publishing" level={3}>
              <WhenToPublish />
            </Section>
            <Section label="Private posts" level={3}>
              <PrivateImageSize />
            </Section>
            <Section label="Questions" level={3}>
              <Questions />
              <WhenPulled />
            </Section>
            {/* Not a setting, but this is where people look for it. */}
            <Section label="Profile" level={3}>
              <p>
                Everyone can read your handle and bio, so they are not kept here. Press "Edit" on your profile page to
                change them.
              </p>
              <Act href={PAGES.profile}>Open your profile</Act>
            </Section>
          </>
        )}
      </Section>
    </>
  );
}
