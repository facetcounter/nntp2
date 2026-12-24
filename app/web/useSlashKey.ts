import { type RefObject, useEffect } from "react";
import { useStored } from "./useStored.ts";

/** Whether the slash key goes to the search box, and a function that changes it. Kept in this browser. */
export function useSlash(): readonly [boolean, (on: boolean) => void] {
  const [kept, keep] = useStored("slash-key");
  return [kept !== "off", (on) => keep(on ? null : "off")];
}

/** Puts the cursor in `box` when the slash key is pressed and no field has it, unless the user switched that off. */
export function useSlashKey(box: RefObject<HTMLInputElement | null>): void {
  const [on] = useSlash();
  useEffect(() => {
    if (!on) return;
    const press = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      // Not `target`, which for a field inside the emoji picker is the picker.
      const at = e.composedPath()[0];
      if (at instanceof Element && at.closest("input, textarea, select") !== null) return;
      // Or the box would get the slash.
      e.preventDefault();
      box.current?.focus();
      box.current?.select();
    };
    document.addEventListener("keydown", press);
    return () => document.removeEventListener("keydown", press);
  }, [on, box]);
}
