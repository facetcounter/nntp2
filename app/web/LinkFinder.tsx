/** "Link to an item", in the line of controls under a box to write in, and the finder that it opens. */
import { useId } from "react";
import { Author } from "./Author.tsx";
import { MAX_FOUND, type useLinkFinder, WRITTEN_BY } from "./useLinkFinder.ts";
import { Act } from "./ui/Act.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Time } from "./ui/Time.tsx";

type Finder = ReturnType<typeof useLinkFinder>;

/** What to say under the box. `id` is for the box to name it as its description. */
export const LinkHint = ({ id }: { id: string }) => <Hint id={id}>Type [[ to link to an item.</Hint>;

export function LinkFinder({ finder, disabled }: { finder: Finder; disabled: boolean }) {
  const id = useId();
  const { opener, popover, field, toggled, sought, results, found, active } = finder;
  const optionId = (n: number) => `${id}-${n}`;
  return (
    <>
      <Act ref={opener} popoverTarget={id} disabled={disabled}>
        Link to an item
      </Act>
      <div ref={popover} id={id} popover="auto" className="picker link-finder" onToggle={toggled}>
        <Field label="Find an item to link to">
          {(control) => (
            <input
              {...control}
              ref={field}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={results.length > 0}
              aria-controls={`${id}-found`}
              aria-activedescendant={active < 0 ? undefined : optionId(active)}
              autoComplete="off"
              value={sought}
              onChange={(e) => finder.seek(e.target.value)}
              onKeyDown={(e) =>
                finder.pressed(e, (to) => document.getElementById(optionId(to))?.scrollIntoView({ block: "nearest" }))
              }
            />
          )}
        </Field>
        <Hint role="status">{outcome(sought, found)}</Hint>
        {/* The key makes each search a new list, which starts at its top. */}
        <ul key={sought} id={`${id}-found`} role="listbox" aria-label="Items" hidden={results.length === 0}>
          {results.map((r, n) => (
            // The field keeps the focus, and `pressed` has its keys.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={r.key}
              id={optionId(n)}
              role="option"
              aria-selected={n === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => finder.choose(r)}
            >
              <Meta>
                {WRITTEN_BY[r.kind]} <Author name={r.name} publicKey={r.author} /> ·{" "}
                {r.private && (
                  <>
                    <strong>Private</strong> ·{" "}
                  </>
                )}
                <Time at={r.created} />
              </Meta>
              {r.title !== undefined && <div className="title">{r.title}</div>}
              {r.line !== "" && <div>{r.line}</div>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** What the search came to, in words. It is read out as it changes. */
function outcome(sought: string, found: number): string {
  if (sought.trim() === "") return "Type words from it, or who wrote it.";
  if (found === 0) return "Nothing found.";
  if (found > MAX_FOUND) return `Showing the latest ${MAX_FOUND} of ${found}. Add a word to see fewer.`;
  return `${found} found.`;
}
