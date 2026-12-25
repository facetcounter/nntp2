import { createContext, useContext, useId } from "react";

/** The name that the radio buttons of one `Choices` share, or nothing where each is a checkbox. */
const RadioName = createContext<string | undefined>(undefined);

/**
 * A question and its choices. With `one`, only one of them can be chosen. With
 * `line` the choices are beside each other, for a line of controls, and only a
 * screen reader gets the question.
 */
export function Choices(
  props: { legend: React.ReactNode; one?: boolean; line?: boolean } & Omit<
    React.ComponentProps<"fieldset">,
    "className"
  >,
) {
  const { legend, one = false, line = false, children, ...rest } = props;
  const name = useId();
  return (
    <fieldset {...rest} className={line ? "ui-choices ui-line" : "ui-choices"}>
      <legend className={line ? "unseen" : undefined}>{legend}</legend>
      <RadioName value={one ? name : undefined}>{children}</RadioName>
    </fieldset>
  );
}

/**
 * One choice, with its words as `children`. `note` is a line under it. `means`
 * is for where there is no room for one: it shows when the pointer rests on the
 * choice, and is read out. On its own a choice is a checkbox. While `waits`,
 * such as for its last change to be saved, it cannot be changed, and keeps the
 * focus, which `disabled` would take away.
 */
export function Choice(props: {
  chosen: boolean;
  onChange: (chosen: boolean) => void;
  disabled?: boolean;
  waits?: boolean;
  note?: React.ReactNode;
  means?: string;
  children: React.ReactNode;
}) {
  const { chosen, onChange, disabled = false, waits = false, note, means, children } = props;
  const name = useContext(RadioName);
  const about = useId();
  const noted = note !== undefined && note !== null && note !== false;
  return (
    <div className="ui-choice">
      <label title={means}>
        <input
          type={name === undefined ? "checkbox" : "radio"}
          name={name}
          checked={chosen}
          disabled={disabled}
          aria-disabled={waits || undefined}
          onChange={(e) => {
            if (!waits) onChange(e.target.checked);
          }}
          aria-describedby={noted || means !== undefined ? about : undefined}
        />
        <span>{children}</span>
      </label>
      {noted && (
        <div id={about} className="ui-hint">
          {note}
        </div>
      )}
      {/* Outside the label, or it would be part of the name. */}
      {means !== undefined && !noted && (
        <span id={about} className="unseen">
          {means}
        </span>
      )}
    </div>
  );
}
