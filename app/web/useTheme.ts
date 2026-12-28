/** Which theme the app has on, and what the user chose. Themes are made by scripts/themes.ts. */
import { useLayoutEffect, useSyncExternalStore } from "react";
import { type Theme, THEMES } from "./themes/list.ts";
import { useStored } from "./useStored.ts";

export type Scheme = Theme["scheme"];
/** A light or a dark theme, or whichever of the two the system has. */
export type Look = Scheme | "system";

/** What the user chose, each null when nothing is chosen. A later version may not know a theme that is kept. */
export interface Kept {
  readonly look: string | null;
  readonly light: string | null;
  readonly dark: string | null;
}

const defaultOf = (scheme: Scheme): Theme => THEMES.find((t) => t.scheme === scheme)!;
/** The theme for `scheme`: the one kept, or the default when there is none such. */
const themeFor = (scheme: Scheme, id: string | null): Theme =>
  THEMES.find((t) => t.scheme === scheme && t.id === id) ?? defaultOf(scheme);
const lookOf = (kept: string | null): Look => (kept === "light" || kept === "dark" ? kept : "system");

/** The theme to show. */
export function chooseTheme(kept: Kept, systemIsDark: boolean): Theme {
  const look = lookOf(kept.look);
  const scheme = look === "system" ? (systemIsDark ? "dark" : "light") : look;
  return themeFor(scheme, kept[scheme]);
}

function useSystemIsDark(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia("(prefers-color-scheme: dark)");
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
}

/**
 * Puts the theme on the page, and gives what is chosen with functions that
 * change it. The browser has a copy, so that the page starts with it.
 */
export function useTheme() {
  const [look, keepLook] = useStored("look");
  const [light, keepLight] = useStored("light-theme");
  const [dark, keepDark] = useStored("dark-theme");
  const showing = chooseTheme({ look, light, dark }, useSystemIsDark());
  // No block in themes.css is for Catppuccin Mocha, so with its id the colours on `:root` are what is left.
  useLayoutEffect(() => {
    document.documentElement.dataset["theme"] = showing.id;
  }, [showing.id]);
  return {
    showing,
    look: lookOf(look),
    light: themeFor("light", light),
    dark: themeFor("dark", dark),
    setLook: (next: Look) => keepLook(next === "system" ? null : next),
    setTheme: (scheme: Scheme, id: string) =>
      (scheme === "light" ? keepLight : keepDark)(id === defaultOf(scheme).id ? null : id),
  };
}
