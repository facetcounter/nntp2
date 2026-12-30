/** The preferences page: how the app behaves, when it publishes, and how large a private image is. */
import { Questions } from "./AskFirst.tsx";
import { Look } from "./Look.tsx";
import { PrivateImageSize } from "./PrivateImageSize.tsx";
import { useAlertChoice } from "./useAlerts.ts";
import { useMemory } from "./queries.ts";
import { WhenPulled } from "./PullToFetch.tsx";
import { PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Choice } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Notice } from "./ui/Notice.tsx";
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
            ? "A change takes effect at once. Your choices are in your private memory, a file in your repository that only you can open, and go out with your next publish. When to publish, the largest image in a private post, and whether you get alerts, are kept on this computer."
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
            <Alerts />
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

/** Whether the browser alerts the user while the page is in the background. Nothing where the browser cannot. */
function Alerts() {
  const alerts = useAlertChoice();
  if (alerts === undefined) return null;
  const { on, blocked, unanswered, choose, sound, chooseSound } = alerts;
  return (
    <Section label="Alerts" level={3}>
      {/* `waits` and not `disabled`: the browser can refuse just after a press, and the choice keeps the focus. */}
      <Choice
        chosen={on}
        onChange={choose}
        waits={blocked}
        note="An alert says who wrote, replied or invited you, and nothing of what they wrote. This choice is for this browser alone."
      >
        Alert me when a message, a reply or an invitation arrives while the app is in the background
      </Choice>
      {!blocked && (
        <Choice
          chosen={sound}
          onChange={chooseSound}
          note={'The app plays it, so "Do Not Disturb" on your computer may not stop it.'}
        >
          Play a sound
        </Choice>
      )}
      <Notice kind="waits">
        {blocked && "Your browser blocks alerts for this page. Its settings for this site undo that."}
        {unanswered && "Alerts are still off, because your browser got no answer. Choose them again to be asked again."}
      </Notice>
    </Section>
  );
}
