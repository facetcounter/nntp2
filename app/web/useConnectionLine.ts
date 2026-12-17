import { useState } from "react";
import { lineField, lineProblem, setLineField, withoutTrust } from "../../src/connectionline.ts";
import type { Found, Trust } from "../types.ts";
import { handleIn } from "./Profile.tsx";

/**
 * The connection line that someone is filling in, and its fields. The line is
 * the only copy of them, so the line and the boxes always agree. `start` is
 * the line to begin with. The one exception is `trust`, which only the list
 * sets: it is taken out of any text that is typed or pasted, and put back in
 * the line that is shown.
 */
export function useConnectionLine(start = "") {
  const [trust, setTrust] = useState<Trust | null>(null);
  const [{ line: typed, nameless }, setState] = useState({
    line: withoutTrust(start),
    /** Whether the user emptied the display name, which would otherwise show the handle. */
    nameless: false,
    /** The key that was filled in for the user. It belongs to the location, and goes with it. */
    foundKey: "",
  });
  const handle = handleOf(typed);
  const line = trust === null || typed.trim() === "" ? typed : `${typed.trimEnd()} trust=${trust}`;

  const setLocation = (location: string) =>
    setState((s) => {
      const key = lineField(s.line, "key") === s.foundKey ? "" : lineField(s.line, "key");
      const changed = setLineField(setLineField(s.line, "key", key), "handle", "");
      return { ...s, line: setLineField(changed, "location", location), foundKey: "" };
    });
  return {
    line,
    location: lineField(typed, "location"),
    key: lineField(typed, "key"),
    /** Your name for them, which is their handle until you change it. */
    name: lineField(typed, "alias") || (nameless ? "" : handle),
    /** How well the user says they know them. Only `setTrust` changes it. */
    trust,
    setTrust,
    problem: lineProblem(typed),
    setLine: (text: string) => setState({ line: withoutTrust(text), nameless: false, foundKey: "" }),
    setLocation,
    setKey: (key: string) => setState((s) => ({ ...s, line: setLineField(s.line, "key", key), foundKey: "" })),
    setName: (name: string) =>
      setState((s) => ({
        ...s,
        line: setLineField(s.line, "alias", name.trim() === handleOf(s.line) ? "" : name),
        nameless: name.trim() === "",
      })),
    /**
     * Fills in what was read at `found.location`. Does nothing when the
     * location is another by now. Keeps a key that the user gave.
     */
    fill: ({ location, publicKey = "", handle: theirs = "" }: Found) =>
      setState((s) => {
        if (lineField(s.line, "location") !== location) return s;
        const given = lineField(s.line, "key");
        const keyed = given === "" ? setLineField(s.line, "key", publicKey) : s.line;
        return { ...s, line: setLineField(keyed, "handle", theirs), foundKey: given === "" ? publicKey : s.foundKey };
      }),
  };
}

/** Their handle, or the one that their repository is named after. */
const handleOf = (line: string) => lineField(line, "handle") || (handleIn(lineField(line, "location")) ?? "");
