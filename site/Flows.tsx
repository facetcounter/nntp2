/**
 * The diagram on the "Interactive diagrams" page: an author on the left, a reader or
 * an audience on the right, and between them what each step works out and
 * hands over. The scenarios are data, in `site/flows.ts`.
 */
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  type ElementId,
  ELEMENTS,
  GLOSSARY,
  keysHeld,
  type Live,
  type Modal,
  type ModalId,
  MODALS,
  parse,
  type Party,
  type Piece,
  type Row,
  type Scenario,
  thoughts,
  SCENARIOS,
  scenarioOf,
  usesKey,
} from "./flows.ts";
import { Doom } from "./Doom.tsx";
import { Nova } from "./Nova.tsx";

/** A term of the glossary. Its meaning shows under the pointer, with the focus, and when it is pressed. */
function TermTip({ term, children }: { term: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(false);
  const id = useId();
  const meaning = (GLOSSARY as Record<string, string>)[term];
  if (meaning === undefined) return <>{children}</>;

  function show(target: HTMLElement): void {
    // Opens to the left when there is no room on the right, in the page or in the dialog it is in.
    const within = (target.closest("dialog") ?? document.documentElement).getBoundingClientRect();
    const at = target.getBoundingClientRect();
    setLeft(at.left + 320 > within.right && at.right - 320 > within.left);
    setOpen(true);
  }
  return (
    <span className="termwrap">
      <button
        type="button"
        className="term"
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onMouseEnter={(e) => show(e.currentTarget)}
        onMouseLeave={() => setOpen(false)}
        onFocus={(e) => show(e.currentTarget)}
        onBlur={() => setOpen(false)}
        onClick={(e) => show(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !open) return;
          // Escape closes the tip first, and the dialog it may be in only after that.
          e.preventDefault();
          setOpen(false);
        }}
      >
        {children}
      </button>
      {open && (
        <span role="tooltip" id={id} className={left ? "tip left" : "tip"}>
          <b>{term}</b> {meaning}
        </span>
      )}
    </span>
  );
}

/** A text of `site/flows.ts`, with its terms, its code and its signs drawn. */
function Text({ text }: { text: string }) {
  return (
    <>
      {parse(text).map((part, i) => {
        if (part.kind === "code") return <code key={i}>{part.text}</code>;
        if (part.kind === "nova") return <Nova key={i} text={part.text} />;
        if (part.kind === "doom") return <Doom key={i} text={part.text} />;
        if (part.kind === "term") {
          return (
            <TermTip key={i} term={part.term}>
              {part.text}
            </TermTip>
          );
        }
        return part.text;
      })}
    </>
  );
}

function Chip({ id, fresh = false }: { id: ElementId; fresh?: boolean }) {
  const element = ELEMENTS[id];
  return (
    <li className={`chip ${element.kind}`}>
      {fresh && <span className="fresh">new </span>}
      <Text text={element.label} />
    </li>
  );
}

function Chips({ ids, fresh = [] }: { ids: readonly ElementId[]; fresh?: readonly ElementId[] }) {
  return (
    <ul className="chips">
      {ids.map((id) => (
        <Chip key={id} id={id} />
      ))}
      {fresh.map((id) => (
        <Chip key={id} id={id} fresh />
      ))}
    </ul>
  );
}

function PieceBox({ piece }: { piece: Piece }) {
  return (
    <div className={`piece ${piece.kind}`}>
      <Text text={piece.name} />
      {piece.size !== undefined && <span className="size">{piece.size}</span>}
    </div>
  );
}

function Diagram({ rows }: { rows: readonly Row[] }) {
  return (
    <ol className="chain">
      {rows.map((row, i) =>
        "op" in row ? (
          <li key={i} className="op">
            <span aria-hidden="true">↓</span> <Text text={row.op} />
          </li>
        ) : (
          <li key={i} className="boxes">
            {row.boxes.map((box) => (
              <PieceBox key={box.name} piece={box} />
            ))}
          </li>
        ),
      )}
    </ol>
  );
}

/** One operation that does not fit its row, as a diagram and a few sentences. */
function Explain({ id, onClose }: { id: ModalId | undefined; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  // The dialog is the browser's own: it holds the focus, and Escape closes it. The focus starts on the title,
  // because the first thing that can take it is a term, and its meaning would open unasked.
  useEffect(() => {
    if (id === undefined) return;
    dialog.current?.showModal();
    heading.current?.focus();
  }, [id]);
  const modal: Modal | undefined = id === undefined ? undefined : MODALS[id];
  return (
    <dialog ref={dialog} className="explain" aria-labelledby={titleId} onClose={onClose}>
      {modal !== undefined && (
        <>
          <h3 id={titleId} ref={heading} tabIndex={-1}>
            {modal.title}
          </h3>
          {modal.diagrams.map((rows, i) => (
            <Diagram key={i} rows={rows} />
          ))}
          {modal.list !== undefined && (
            <ol>
              {modal.list.map((line) => (
                <li key={line}>
                  <Text text={line} />
                </li>
              ))}
            </ol>
          )}
          {modal.text.map((line) => (
            <p key={line}>
              <Text text={line} />
            </p>
          ))}
          <form method="dialog">
            <button type="submit">Close</button>
          </form>
        </>
      )}
    </dialog>
  );
}

/** How a check came out, and the post it lets through. Both are drawn: nothing here is worked out. */
function Outcome({ live, failed }: { live: Live; failed: boolean }) {
  if (live === "verdict") {
    return (
      <p className={failed ? "verdict bad" : "verdict good"}>
        {failed
          ? "✗ The signature does not match these bytes."
          : "✓ The signature matches every byte. Brian's key signed exactly this."}
      </p>
    );
  }
  return failed ? null : (
    <p className="shown">
      <b>brianKantor</b> Lunch on Friday?
    </p>
  );
}

/** One person, as the plain outline of a head and shoulders in their own colour, set in a frame. */
function Portrait({ name }: { name: string }) {
  return (
    <div className={`portrait ${TONES[name]!}`}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="18" r="8" />
        <path d="M8 42C8 33 15 29 24 29C33 29 40 33 40 42" />
      </svg>
    </div>
  );
}

const TONES: Record<string, string> = {
  brianKantor: "tone-brian",
  philLapsley: "tone-phil",
  "facetcounter-test": "tone-you",
};

export function Flows() {
  const [scenario, setScenario] = useState<Scenario>(() => scenarioOf(location.hash.slice(1)) ?? SCENARIOS[0]!);
  const [done, setDone] = useState(0);
  const [changed, setChanged] = useState(false);
  const [modal, setModal] = useState<ModalId>();
  const next = useRef<HTMLButtonElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  // Set when the visitor presses a step, so that the focus follows to the next one and never moves on its own.
  const follow = useRef(false);
  const tamperId = useId();

  function start(chosen: Scenario): void {
    setScenario(chosen);
    setDone(0);
    setChanged(false);
  }

  // The address is outside React. A link from another page names a scenario in it.
  useEffect(() => {
    const read = (): void => {
      const named = scenarioOf(location.hash.slice(1));
      if (named !== undefined) start(named);
    };
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);

  // The button that was pressed is gone, so the focus goes to the one that took its place, on either side.
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    // It never scrolls the page: the picture stays where the visitor is looking.
    (next.current ?? again.current)?.focus({ preventScroll: true });
  }, [done, scenario]);

  function choose(chosen: Scenario): void {
    start(chosen);
    history.replaceState(null, "", `#${chosen.id}`);
  }

  function step(to: number): void {
    // Back stays where it is while it can be pressed again.
    follow.current = to > done || to === 0;
    setDone(to);
  }

  const { steps } = scenario;
  const finished = done === steps.length;
  const shown = done === 0 ? undefined : steps[done - 1]!;
  const coming = finished ? undefined : steps[done]!;
  const held = keysHeld(scenario, done);
  const thinks = thoughts(scenario, done);
  const title: Record<Party, string> = { author: "Author", reader: scenario.right };
  // The switch only draws what a changed copy leads to.
  const failed = changed;
  // The switch is there from the step that checks the copy.
  const canTamper = steps.slice(0, done).some((s) => s.tamper === true);

  /** One side: who it is, the keys it holds, and its button when the next step is its own. */
  const party = (who: Party): ReactNode => {
    const people = who === "author" ? ["brianKantor"] : scenario.people;
    const turn = coming?.who === who;
    return (
      <div className={`party by-${who} ${TONES[people[0]!]}${turn ? " turn" : ""}`}>
        {/* What they think they are doing. It changes far less often than the steps do. */}
        <p className={thinks[who] === undefined ? "thought none" : "thought"} key={thinks[who] ?? ""}>
          {thinks[who] !== undefined && (
            <>
              <span className="sr">Thinks: </span>
              {thinks[who]}
            </>
          )}
        </p>
        <div className="faces">
          {people.map((name) => (
            <Portrait key={name} name={name} />
          ))}
        </div>
        <h3>{title[who]}</h3>
        <p className="person">{people.join(" and ")}</p>
        <p className="holds">Holds</p>
        {held[who].length === 0 ? <p className="small muted nokeys">No key yet.</p> : <Chips ids={held[who]} />}
        <div className="act">
          {coming !== undefined && turn ? (
            <>
              <button type="button" ref={next} onClick={() => step(done + 1)}>
                {done + 1}. {coming.button}
              </button>
              <p className="holds">With</p>
              <Chips ids={coming.uses} fresh={coming.fresh ?? []} />
              {!usesKey(coming) && <p className="small muted nokey">No key is used.</p>}
            </>
          ) : coming === undefined && steps.at(-1)!.who === who ? (
            // The last one to act gets the way back to the start, where its button was.
            <button type="button" className="secondary" ref={next} onClick={() => step(0)}>
              Start again
            </button>
          ) : (
            <p className="small muted idle">
              {coming === undefined ? "Nothing more to do." : `Waits for the ${title[coming.who].toLowerCase()}.`}
            </p>
          )}
        </div>
      </div>
    );
  };

  /** The middle: what the last step worked out and handed over. It is drawn again in place for each step. */
  const scene = (): ReactNode => {
    if (shown === undefined) {
      return (
        <div className="phase start">
          <p className="lede">{scenario.intro}</p>
          <p className="muted">
            {steps.length} steps. The {title[steps[0]!.who].toLowerCase()} goes first: press the button on that side.
          </p>
        </div>
      );
    }
    const crossing = shown.crosses;
    const out: readonly Piece[] =
      shown.shows ??
      [...(shown.fresh ?? []), ...shown.makes].map((id) => ({ kind: ELEMENTS[id].kind, name: ELEMENTS[id].label }));
    const op = failed && shown.changed !== undefined ? "shows nothing" : shown.op;
    return (
      // The key makes each step a new element, so that it comes in afresh.
      <div className="phase" key={`${scenario.id} ${done}`}>
        <p className={`doer ${TONES[shown.who === "author" ? "brianKantor" : scenario.people[0]!]}`}>
          {done}. {shown.button}
        </p>
        <div className="machine">
          <ul className="in" aria-label="Goes in">
            {shown.uses.map((id) => (
              <Chip key={id} id={id} />
            ))}
            {(shown.fresh ?? []).map((id) => (
              <Chip key={id} id={id} fresh />
            ))}
          </ul>
          <p className="opbox">
            <Text text={op} />
          </p>
          <div className="out" role="group" aria-label="Comes out">
            {out.map((piece, i) => (
              <PieceBox key={i} piece={piece} />
            ))}
            {out.length === 0 && shown.live === undefined && crossing === undefined && (
              <p className="small muted">Nothing new.</p>
            )}
            {crossing !== undefined && (
              <p className="small muted">
                The {crossing.to === "reader" ? scenario.right.toLowerCase() : "author"} has it now.
              </p>
            )}
          </div>
        </div>
        {shown.live !== undefined && <Outcome live={shown.live} failed={failed} />}
        <p className="did">
          <Text text={failed && shown.changed !== undefined ? shown.changed : shown.did} />
        </p>
        {shown.limit !== undefined && (
          <p className="note limit">
            <Text text={shown.limit} />
          </p>
        )}
        {shown.modal !== undefined && (
          <button type="button" className="secondary how" onClick={() => setModal(shown.modal)}>
            How this works: {MODALS[shown.modal].title}
          </button>
        )}
      </div>
    );
  };

  const crossing = shown?.crosses;
  return (
    <div className="flows">
      <div className="row contexts" role="group" aria-label="Scenario">
        {SCENARIOS.map((s) => (
          <button key={s.id} type="button" aria-pressed={s.id === scenario.id} onClick={() => choose(s)}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="stage">
        {party("author")}
        <div className="scene">
          <ol className="stepdots" aria-label="Steps">
            {steps.map((s, i) => (
              <li
                key={i}
                className={i < done ? "dot-done" : i === done ? "dot-now" : ""}
                aria-current={i === done - 1 ? "step" : undefined}
                title={`${i + 1}. ${s.button}`}
              >
                <span className="sr">
                  {i + 1}. {s.button}
                  {i < done ? ", done" : ""}
                </span>
              </li>
            ))}
          </ol>
          <div className={`track${crossing === undefined ? "" : ` live to-${crossing.to}`}`}>
            <span className="end" aria-hidden="true" />
            {crossing !== undefined && (
              <p className="parcel" key={`${scenario.id} ${done}`}>
                <span className="sr">
                  The {crossing.to === "reader" ? scenario.right.toLowerCase() : "author"} now has:{" "}
                </span>
                {crossing.what}
              </p>
            )}
            {canTamper && (
              <label className="tamper" htmlFor={tamperId}>
                <input id={tamperId} type="checkbox" checked={changed} onChange={(e) => setChanged(e.target.checked)} />
                Change one letter of Phil's copy
              </label>
            )}
          </div>
          {scene()}
        </div>
        {party("reader")}
      </div>

      <p role="status" className="small muted">
        {shown === undefined
          ? `${steps.length} steps. The ${title[steps[0]!.who].toLowerCase()} goes first.`
          : `Step ${done} of ${steps.length} is done: ${shown.button}.${finished ? " That is all of them." : ""}`}
      </p>
      <div className="row">
        <button type="button" className="secondary" disabled={done === 0} onClick={() => step(done - 1)}>
          Back
        </button>
        <button type="button" className="secondary" ref={again} disabled={done === 0} onClick={() => step(0)}>
          Start again
        </button>
      </div>

      <div className="gives single">
        <div>
          <h4>What this does not do</h4>
          <ul>
            {scenario.limits.map((line) => (
              <li key={line}>
                <Text text={line} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <Explain id={modal} onClose={() => setModal(undefined)} />
    </div>
  );
}
