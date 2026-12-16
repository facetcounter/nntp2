import { useLayoutEffect, useRef } from "react";

/**
 * The value as it is now, for what runs after a wait. A function that waited
 * still has the values from when it was called, and the user may have typed
 * something since.
 */
export function useLatest<Value>(value: Value): { readonly current: Value } {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  }, [value]);
  return latest;
}
