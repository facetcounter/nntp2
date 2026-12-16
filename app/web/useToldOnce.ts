import { useState } from "react";
import { useStored } from "./useStored.ts";

/**
 * Says something before the first time that `run` runs in this browser, and
 * not again. `asking` is whether to say it now. `go` is the answer yes.
 */
export function useToldOnce(key: string, run: () => void) {
  const [told, keep] = useStored(key);
  const [asking, setAsking] = useState(false);
  return {
    asking,
    start: () => (told === null ? setAsking(true) : run()),
    go: () => {
      keep("told");
      setAsking(false);
      run();
    },
    cancel: () => setAsking(false),
  };
}
