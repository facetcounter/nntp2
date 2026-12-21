/**
 * The two signs about private keys: the black hole for a lost one, and the
 * supernova for one that someone else has. This finds the words they go on.
 */
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Doom } from "./Doom.tsx";
import { Nova } from "./Nova.tsx";

/** Draws every element that has `data-doom` or `data-nova`. Without scripts, its words stay as they are. */
export function drawSigns(): void {
  const draw = (selector: string, sign: (text: string) => ReactNode): void => {
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      createRoot(element).render(sign(element.textContent.trim().replace(/\s+/g, " ")));
    }
  };
  draw("[data-doom]", (text) => <Doom text={text} />);
  draw("[data-nova]", (text) => <Nova text={text} />);
}

/** Text with `*words*` drawn as the black hole, and `~words~` as the supernova. */
export function Signs({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*]+\*|~[^~]+~)/).map((part, i) => {
        if (i % 2 === 0) return part;
        const words = part.slice(1, -1);
        return part.startsWith("*") ? <Doom key={i} text={words} /> : <Nova key={i} text={words} />;
      })}
    </>
  );
}
