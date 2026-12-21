import { createContext, useContext, useId } from "react";

/** The name that the radio buttons of one `Choices` share, or nothing where each is a checkbox. */
const RadioName = createContext<string | undefined>(undefined);

/** A question and its choices. With `one`, only one of them can be chosen. */
export function Choices(
  props: { legend: React.ReactNode; one?: boolean } & Omit<React.ComponentProps<"fieldset">, "className">,
) {
  const { legend, one = false, children, ...rest } = props;
  const name = useId();
  return (
    <fieldset {...rest} className="ui-choices">
      <legend>{legend}</legend>
      <RadioName value={one ? name : undefined}>{children}</RadioName>
    </fieldset>
  );
}

/** One choice, with its words as `children`. `note` is a line under it. On its own it is a checkbox. */
export function Choice(props: {
  chosen: boolean;
  onChange: (chosen: boolean) => void;
  disabled?: boolean;
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { chosen, onChange, disabled = false, note, children } = props;
  const name = useContext(RadioName);
  const about = useId();
  const noted = note !== undefined && note !== null && note !== false;
  return (
    <div className="ui-choice">
      <label>
        <input
          type={name === undefined ? "checkbox" : "radio"}
          name={name}
          checked={chosen}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={noted ? about : undefined}
        />
        <span>{children}</span>
      </label>
      {noted && (
        <div id={about} className="ui-hint">
          {note}
        </div>
      )}
    </div>
  );
}
