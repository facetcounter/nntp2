/** The preferences page: how the app behaves, and when it publishes. Nothing here is content, and none of it is published. */
import { Questions } from "./AskFirst.tsx";
import { Look } from "./Look.tsx";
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
      <Section label="Preferences">
        <Hint>These are kept on this computer. A change takes effect at once, and none of it is published.</Hint>
        <Look />
        {ready && (
          <>
            <Section label="Publishing" level={3}>
              <WhenToPublish />
            </Section>
            <Section label="Questions" level={3}>
              <Questions />
            </Section>
          </>
        )}
      </Section>
    </>
  );
}
