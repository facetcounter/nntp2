import { THEMES } from "./themes/list.ts";
import { useSlash } from "./useSlashKey.ts";
import { type Look as Chosen, type Scheme, useTheme } from "./useTheme.ts";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";

const LOOKS: readonly { readonly look: Chosen; readonly name: string }[] = [
  { look: "system", name: "Match the system" },
  { look: "light", name: "Light" },
  { look: "dark", name: "Dark" },
];

const PICKERS: readonly { readonly scheme: Scheme; readonly name: string }[] = [
  { scheme: "light", name: "Light theme" },
  { scheme: "dark", name: "Dark theme" },
];

/** Chooses between a light and a dark look, and the theme for each. */
export function Look() {
  const theme = useTheme();
  const [slash, setSlash] = useSlash();
  return (
    <Section label="Look" level={3}>
      <Choices legend="Look" one line>
        {LOOKS.map((l) => (
          <Choice key={l.look} chosen={theme.look === l.look} onChange={() => theme.setLook(l.look)}>
            {l.name}
          </Choice>
        ))}
      </Choices>
      <details>
        <summary>More themes</summary>
        <div className="choices">
          {PICKERS.map(({ scheme, name }) => (
            <Field key={scheme} label={name}>
              {(control) => (
                <select {...control} value={theme[scheme].id} onChange={(e) => theme.setTheme(scheme, e.target.value)}>
                  {THEMES.filter((t) => t.scheme === scheme).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ))}
        </div>
      </details>
      {/* A theme picked for the look that is not on changes nothing to see. */}
      <Hint role="status">Showing now: {theme.showing.name}</Hint>
      <Choice chosen={slash} onChange={setSlash} note="It puts the cursor in the search box, when you are not typing.">
        Press / to search
      </Choice>
    </Section>
  );
}
