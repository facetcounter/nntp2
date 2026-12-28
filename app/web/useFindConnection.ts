import { useRef, useState } from "react";
import { readWho } from "../../src/githubaddress.ts";
import type { Found } from "../types.ts";
import { useFind } from "./queries.ts";

/** What finding someone fills in. `location` is the one filled in now, which is the one chosen. */
export interface FindTarget {
  readonly location: string;
  readonly onLocation: (location: string) => void;
  readonly onFound: (found: Found) => void;
  /** Called with a connection line, which needs no finding. */
  readonly onLine: (line: string) => void;
}

/** How the user says whom to find. Either finds the same way: the choice is which words the box has. */
export type FindBy = "handle" | "url";

/** Finds whoever the typed text names, and fills in the one found, or the one chosen when there are several. */
export function useFindConnection({ onLocation, onFound, onLine }: FindTarget, start = "") {
  const [text, setText] = useState(start);
  // An address that is there from the start is an address.
  const [by, setBy] = useState<FindBy>(start === "" ? "handle" : "url");
  const box = useRef<HTMLInputElement>(null);
  const find = useFind();
  const choose = (found: Found) => {
    onLocation(found.location);
    onFound(found);
  };
  const begin = () => {
    if (/(^|\s)location=/.test(text)) {
      onLine(text);
      setText("");
      // There is nothing to find any more, so the button that had the focus is disabled.
      box.current?.focus();
      return;
    }
    const read = readWho(text);
    // What the address says is there at once, and the profile follows.
    if (read !== undefined && "location" in read) onLocation(read.location);
    find.mutate(text.trim(), {
      onSuccess({ account, found }) {
        if (account === undefined) found.forEach(onFound);
        else if (found.length === 1) choose(found[0]!);
      },
    });
  };
  return {
    text,
    setText,
    by,
    setBy,
    /** For the box with the text. */
    box,
    start: begin,
    choose,
    looking: find.isPending,
    error: find.error,
    result: find.data,
  };
}
