/** The verbs page: everything a user can do, by the thing it acts on. */
import { useState } from "react";
import { thingOf, VERBS } from "./verbs.ts";

const THINGS = [...new Set(VERBS.map(thingOf))];

export function Verbs() {
  const [thing, setThing] = useState<string>();
  const shown = VERBS.filter((verb) => thing === undefined || thingOf(verb) === thing);
  return (
    <div>
      <div className="row filters" role="group" aria-label="Show verbs for">
        <button type="button" aria-pressed={thing === undefined} onClick={() => setThing(undefined)}>
          everything
        </button>
        {THINGS.map((t) => (
          <button key={t} type="button" aria-pressed={thing === t} onClick={() => setThing(t)}>
            {t}
          </button>
        ))}
      </div>
      <ul className="plans verbs">
        {shown.map((verb) => (
          <li key={verb.name} className="card plan enter">
            <code className="verb">{verb.name}</code>
            <span className={`badge ${verb.changes ? "todo" : "ready"}`}>{verb.changes ? "changes" : "reads"}</span>
            <p>{verb.does}</p>
            <p className="waits">
              <code>nntp2 {verb.name}</code>
              {verb.context !== undefined && (
                <>
                  {" · "}
                  <a href={`./cryptography-more.html#${verb.context}`}>what the keys do</a>
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
