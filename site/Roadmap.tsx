/** The roadmap page: every plan in `docs/plans/`, under headings, with a filter. */
import { useState } from "react";
import plans from "virtual:plans";
import { REPO, Ticks } from "./common.tsx";
import { type Plan, planUrl, type State, STATE_NAME, STATES, THEME_ORDER } from "./roadmap.ts";

/** What each filter button says. */
const FILTER_NAME: Record<State, string> = {
  done: "Built",
  ready: "Ready to build",
  reviews: "Reviews needed",
  todo: "Ideas",
};

export function Roadmap() {
  const [only, setOnly] = useState<State>();
  const count = (state: State): number => plans.filter((p) => p.state === state).length;
  const shown = plans.filter((p) => only === undefined || p.state === only);

  return (
    <div>
      <div className="row filters" role="group" aria-label="Show">
        <button type="button" aria-pressed={only === undefined} onClick={() => setOnly(undefined)}>
          All {plans.length}
        </button>
        {STATES.map((state) => (
          <button key={state} type="button" aria-pressed={only === state} onClick={() => setOnly(state)}>
            {FILTER_NAME[state]} {count(state)}
          </button>
        ))}
      </div>
      <p className="small">
        <a href={`${REPO}/tree/main/plans`}>See the plans folder on GitHub</a>
      </p>
      {THEME_ORDER.map((theme) => {
        const inTheme = shown.filter((p) => p.theme === theme);
        if (inTheme.length === 0) return null;
        return (
          <div className="theme" key={theme}>
            <h3>{theme}</h3>
            <ul className="plans">
              {inTheme.map((plan) => (
                <PlanCard key={plan.name} plan={plan} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function PlanCard({ plan }: { plan: Plan }) {
  return (
    <li className="card plan">
      <a href={planUrl(REPO, plan)}>{plan.title}</a>
      <span className={`badge ${plan.state}`}>
        {STATE_NAME[plan.state]}
        {plan.low && ", low priority"}
      </span>
      <p>
        <Ticks text={plan.summary} />
      </p>
      {plan.after.length > 0 && <p className="waits">after: {plan.after.join(", ")}</p>}
    </li>
  );
}
