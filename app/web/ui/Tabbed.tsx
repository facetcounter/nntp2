/** Parts of a page of which one shows at a time, each under a tab. */
import { useId, useRef } from "react";

export interface Tab<Id extends string> {
  readonly id: Id;
  readonly name: string;
  readonly panel: React.ReactNode;
}

/**
 * A row of tabs, and under it what the `open` one is for. The others are hidden and not taken out, so that what was
 * typed or opened in them stays. `label` names the row. The arrow keys, Home and End go from tab to tab, and the Tab
 * key goes on into the panel. Do not use it for the pages, which are links: see `Tabs`.
 */
export function Tabbed<Id extends string>(props: {
  label: string;
  tabs: readonly Tab<Id>[];
  open: Id;
  onOpen: (id: Id) => void;
}) {
  const { label, tabs, open, onOpen } = props;
  const base = useId();
  const row = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: React.KeyboardEvent, at: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const last = tabs.length - 1;
    const to = { ArrowLeft: at === 0 ? last : at - 1, ArrowRight: at === last ? 0 : at + 1, Home: 0, End: last }[
      event.key
    ];
    if (to === undefined) return;
    // The keys would scroll the row or the page.
    event.preventDefault();
    onOpen(tabs[to]!.id);
    (row.current?.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <>
      <div ref={row} className="ui-tabs" role="tablist" aria-label={label}>
        {tabs.map(({ id, name }, at) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${base}-${id}-tab`}
            aria-selected={id === open}
            tabIndex={id === open ? 0 : -1}
            onClick={() => onOpen(id)}
            onKeyDown={(event) => onKeyDown(event, at)}
          >
            {name}
          </button>
        ))}
      </div>
      {tabs.map(({ id, panel }) => (
        <div key={id} role="tabpanel" aria-labelledby={`${base}-${id}-tab`} hidden={id !== open}>
          {panel}
        </div>
      ))}
    </>
  );
}
