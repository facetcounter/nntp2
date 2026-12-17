/** How well the user knows a connection: the list to choose it from, and the words for it. The words are in `src/trust.ts`. */
import { useId } from "react";
import { TRUST_PUBLIC } from "../../src/privacy.ts";
import { NOT_SAID, STEPS, TO_CHOOSE } from "../../src/trust.ts";
import type { Trust } from "../types.ts";

/** The list, with who can read what is chosen beside it. `null` is "Not said". */
export function ChooseTrust(props: {
  value: Trust | null;
  onChange: (trust: Trust | null) => void;
  disabled?: boolean;
}) {
  const { value, onChange, disabled = false } = props;
  const note = useId();
  return (
    <>
      <label>
        How well you know them
        <select
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : (Number(e.target.value) as Trust))}
          disabled={disabled}
          aria-describedby={note}
        >
          <option value="">{NOT_SAID}</option>
          {STEPS.map((step) => (
            <option key={step} value={step}>
              {TO_CHOOSE[step]}
            </option>
          ))}
        </select>
      </label>
      <p id={note} className="muted small">
        {TRUST_PUBLIC}
      </p>
    </>
  );
}
