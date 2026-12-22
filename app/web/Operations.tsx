import { type Operation, useOperations } from "./operations.ts";
import { Act } from "./ui/Act.tsx";
import { Meta } from "./ui/Meta.tsx";
import { type Kind, Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";

const KINDS: Readonly<Record<Operation["state"], Kind>> = {
  running: "note",
  done: "done",
  partly: "waits",
  failed: "failed",
};

/** What is running now, and how the last few things the user did came out. */
export function Operations() {
  const operations = useOperations();
  return (
    <section className="operations" aria-label="Activity" data-testid="operations">
      <div role="status">
        {operations.length === 0 ? (
          <Meta>Nothing is running.</Meta>
        ) : (
          <ul>
            {operations.map((o) => (
              <li key={o.id}>
                <Status kind={KINDS[o.state]}>
                  <Time at={new Date(o.at).toISOString()} /> <span>{o.text}</span>{" "}
                  {o.detail !== undefined && <span>{o.detail}</span>}
                  {/* Under the words: the column is too narrow for it beside them. */}
                  {o.help !== undefined && (
                    <div>
                      <Act href={o.help.href}>{o.help.text}</Act>
                    </div>
                  )}
                </Status>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
