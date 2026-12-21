/** What both signs about private keys are drawn in: a link to the page that says what each one means. */
import type { MouseEvent, ReactNode } from "react";

/** How long a touch shows the sign before the page changes, in milliseconds. A pointer has already shown it. */
const SHOW = 1000;

/** A touch starts the sign and follows the link at once, so the visitor would not see it. This waits. */
function afterTheSign(event: MouseEvent<HTMLAnchorElement>): void {
  const touched = (event.nativeEvent as PointerEvent).pointerType === "touch";
  if (!touched || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  event.preventDefault();
  const { href } = event.currentTarget;
  setTimeout(() => location.assign(href), SHOW);
}

export function SignLink({ to, sign, children }: { to: "lost" | "exposed"; sign: string; children: ReactNode }) {
  return (
    <a className={`sign ${sign}`} href={`./what-happened.html#${to}`} onClick={afterTheSign}>
      {children}
    </a>
  );
}
