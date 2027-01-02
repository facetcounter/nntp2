import { useId, useRef } from "react";
import type { Status } from "../types.ts";
import { connectionLineOf, CopyLine } from "./Profile.tsx";
import { type Page, PAGES } from "./usePage.ts";
import { Hint } from "./ui/Hint.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";

/** The gear. The button or the link that it is in names it, so this is hidden from a screen reader. */
function GearIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <circle cx="8" cy="8" r="3.6" />
      <path d="M8 1v2.4M8 12.6V15M1 8h2.4M12.6 8H15M3.05 3.05l1.7 1.7M11.25 11.25l1.7 1.7M3.05 12.95l1.7-1.7M11.25 4.75l1.7-1.7" />
    </svg>
  );
}

/** The pages that the gear opens, in the order of the menu. */
const MENU = [
  ["profile", "Profile"],
  ["hosting", "Hosting and connecting"],
  ["preferences", "Settings"],
] as const;

/**
 * The end of the header: who the user is, and the gear. The name opens the copy of their `connection` line and
 * nothing else, and the gear a menu of the pages about them and the app. Before they are set up there is no name,
 * and the gear is a link to "Settings", the one page that opens then.
 */
export function YourMenu({ status, page }: { status: Status | undefined; page: Page }) {
  const ready = status?.stage === "ready";
  return (
    <div className="yours">
      {ready && <YourName status={status} />}
      {ready ? (
        <Gear page={page} />
      ) : (
        <a
          className="gear"
          href={PAGES.preferences}
          aria-label="Settings"
          title="Settings"
          aria-current={page === "preferences" ? "page" : undefined}
        >
          <GearIcon />
        </a>
      )}
    </div>
  );
}

/** The user's name, which opens "Copy connection string". */
function YourName({ status }: { status: Status }) {
  const id = useId();
  const { handle, publicKey } = status.profile!;
  const line = connectionLineOf(status);
  const menu = useRef<HTMLDivElement>(null);
  // A link in a menu goes to its page, and the menu has done its work. The browser closes one only for a press outside it.
  const close = () => menu.current?.hidePopover();
  return (
    <>
      <button className="name" popoverTarget={id}>
        <span>
          {handle ?? "(no handle)"} <PublicKey id={publicKey} />
        </span>
        <span aria-hidden="true">▾</span>
      </button>
      <div ref={menu} id={id} popover="auto" className="your-menu">
        {line === "" || status.unreadableOrigin !== undefined ? (
          <Hint>
            No one can add you as a connection yet.{" "}
            <a href={PAGES.profile} onClick={close}>
              Your profile
            </a>{" "}
            says why.
          </Hint>
        ) : (
          <CopyLine line={line} />
        )}
      </div>
    </>
  );
}

/** The gear, and the menu that it opens. */
function Gear({ page }: { page: Page }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const close = () => menu.current?.hidePopover();
  return (
    <>
      <button
        className="gear"
        popoverTarget={id}
        aria-label="Profile, hosting and settings"
        title="Profile, hosting and settings"
        // Not `aria-current`, which is for a link to the page: the link in the menu has it.
        data-open={MENU.some(([to]) => to === page) || undefined}
      >
        <GearIcon />
      </button>
      <div ref={menu} id={id} popover="auto" className="your-menu">
        <ul>
          {MENU.map(([to, name]) => (
            <li key={to}>
              <a href={PAGES[to]} aria-current={page === to ? "page" : undefined} onClick={close}>
                {name}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
