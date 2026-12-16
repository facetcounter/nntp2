/** The cache of what the server has, set up for a server on this machine. */
import { focusManager, QueryClient } from "@tanstack/react-query";
import { mutationCache } from "./operations.ts";

/**
 * Reads everything again when the user comes back to the page. From a window
 * beside it, such as a terminal, only `focus` says so: the page was in view
 * all along, and `visibilitychange` is for a tab that was hidden.
 */
focusManager.setEventListener((onFocus) => {
  const back = () => onFocus();
  window.addEventListener("focus", back);
  window.addEventListener("visibilitychange", back);
  return () => {
    window.removeEventListener("focus", back);
    window.removeEventListener("visibilitychange", back);
  };
});

/**
 * An error is a real one, so trying again only delays showing it, and being
 * offline is no reason to wait.
 */
export const createClient = () =>
  new QueryClient({
    mutationCache,
    defaultOptions: {
      queries: { retry: false, networkMode: "always" },
      mutations: { networkMode: "always" },
    },
  });
