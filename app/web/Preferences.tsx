/** The preferences page: how the app behaves, when it publishes, and how large a private image is. Nothing here is content, and none of it is published. */
import { Questions } from "./AskFirst.tsx";
import { Look } from "./Look.tsx";
import { PrivateImageSize } from "./PrivateImageSize.tsx";
import { WhenPulled } from "./PullToFetch.tsx";
import { PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";
import { WhenToPublish } from "./WhenToPublish.tsx";

/** `ready` is whether the user is set up. Before that, what belongs to an identity is left out. */
export function Preferences({ ready }: { ready: boolean }) {
  return (
    <>
      {!ready && <Act href={PAGES.profile}>Back to setting up</Act>}
      <Section label="Settings">
        <Hint>These are kept on this computer. A change takes effect at once, and none of it is published.</Hint>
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
                Your handle and bio are published, so they are not kept here. Press "Edit" on your profile page to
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
