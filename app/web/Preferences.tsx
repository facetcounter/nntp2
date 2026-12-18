/** The preferences page: how the app behaves, and when it publishes. Nothing here is content, and none of it is published. */
import { Questions } from "./AskFirst.tsx";
import { Look } from "./Look.tsx";
import { PAGES } from "./usePage.ts";
import { WhenToPublish } from "./WhenToPublish.tsx";

/** `ready` is whether the user is set up. Before that, what belongs to an identity is left out. */
export function Preferences({ ready }: { ready: boolean }) {
  return (
    <>
      <p className="small">
        {ready ? <a href={PAGES.feed}>Back to the feed</a> : <a href={PAGES.profile}>Back to setting up</a>}
      </p>
      <section className="card">
        <h2>Preferences</h2>
        <p className="muted small">
          These are kept on this computer. A change takes effect at once, and none of it is published.
        </p>
        <Look />
        {ready && (
          <>
            <h3>Publishing</h3>
            <WhenToPublish />
            <h3>Questions</h3>
            <Questions />
          </>
        )}
      </section>
    </>
  );
}
