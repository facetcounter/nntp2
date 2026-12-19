/** The breakdown on the cryptography page: choose what you are doing, and see what each key does. */
import { useEffect, useState } from "react";
import plans from "virtual:plans";
import { REPO } from "./common.tsx";
import { type Context, CONTEXTS } from "./contexts.ts";
import { planUrl, STATE_NAME } from "./roadmap.ts";
import { Signs } from "./Signs.tsx";

/** The context the page's address names, such as `#signing`, if it names one. */
function fromAddress(): Context | undefined {
  return CONTEXTS.find((c) => `#${c.id}` === location.hash);
}

export function Contexts() {
  const [context, setContext] = useState<Context>(() => fromAddress() ?? CONTEXTS[0]!);

  // The address is outside React. A link from the guide names a context in it.
  useEffect(() => {
    const follow = (): void => {
      const named = fromAddress();
      if (named === undefined) return;
      setContext(named);
      document.getElementById("which-key")?.scrollIntoView();
    };
    follow();
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, []);

  function choose(next: Context): void {
    setContext(next);
    history.replaceState(null, "", `#${next.id}`);
  }

  const plan = context.plan === undefined ? undefined : plans.find((p) => p.name === context.plan);
  return (
    <div>
      <div className="row contexts" role="group" aria-label="What you are doing">
        {CONTEXTS.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === context.id} onClick={() => choose(c)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="context" aria-live="polite">
        <h3>
          {context.label}
          {plan === undefined ? (
            <span className="badge done">{STATE_NAME.done}</span>
          ) : (
            <span className={`badge ${plan.state}`}>{STATE_NAME[plan.state]}</span>
          )}
        </h3>
        <p className="prose-wide">{context.sees}</p>
        {plan !== undefined && plan.state !== "done" && (
          <p className="prose-wide small muted">
            This is not in the app yet. What is here comes from <a href={planUrl(REPO, plan)}>its plan</a>, and can
            change before it is built.
          </p>
        )}
        <div className="halves">
          {context.keys.map((use) => (
            <div key={use.whose} className={`half ${use.key}`}>
              <h4>
                {use.whose}
                {use.key === "none" && " · not used"}
              </h4>
              <p>{use.does}</p>
            </div>
          ))}
        </div>
        <div className="gives">
          <div>
            <h4>What that gives you</h4>
            <ul>
              {context.gives.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4>What it does not</h4>
            <ul>
              {context.not.map((line) => (
                <li key={line}>
                  <Signs text={line} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
