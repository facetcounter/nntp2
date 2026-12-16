import { useState } from "react";
import { lineField, lineProblem, setLineField } from "../../src/connectionline.ts";
import type { Found } from "../types.ts";
import { handleIn } from "./Profile.tsx";

/**
 * The connection line that someone is filling in, and its fields. The line is
 * the only copy of them, so the line and the boxes always agree. `start` is
 * the line to begin with.
 */
export function useConnectionLine(start = "") {
  const [{ line, nameless }, setState] = useState({
    line: start,
    /** Whether the user emptied the display name, which would otherwise show the handle. */
    nameless: false,
    /** The key that was filled in for the user. It belongs to the location, and goes with it. */
    foundKey: "",
  });
  const handle = handleOf(line);

  const setLocation = (location: string) =>
    setState((s) => {
      const key = lineField(s.line, "key") === s.foundKey ? "" : lineField(s.line, "key");
      const changed = setLineField(setLineField(s.line, "key", key), "handle", "");
      return { ...s, line: setLineField(changed, "location", location), foundKey: "" };
    });
  return {
    line,
    location: lineField(line, "location"),
    key: lineField(line, "key"),
    /** Your name for them, which is their handle until you change it. */
    name: lineField(line, "alias") || (nameless ? "" : handle),
    problem: lineProblem(line),
    setLine: (text: string) => setState({ line: text, nameless: false, foundKey: "" }),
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
