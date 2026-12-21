import { useId } from "react";
import { Status } from "./Status.tsx";

/** What the control in a `Field` must be given, so that its label, its hint and its error belong to it. */
export interface Control {
  readonly id: string;
  readonly "aria-describedby": string | undefined;
  readonly "aria-invalid": true | undefined;
}

/**
 * A label, its control, a hint under it, and what is wrong with what was
 * typed. `children` draws the control: `{(control) => <input {...control} />}`.
 */
export function Field(props: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | undefined;
  children: (control: Control) => React.ReactNode;
}) {
  const { label, hint, error, children } = props;
  const id = useId();
  const [hintId, errorId] = [`${id}-hint`, `${id}-error`];
  const about = [hint !== undefined && hintId, error !== undefined && errorId].filter((x) => x !== false);
  return (
    <div className="ui-field">
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        "aria-describedby": about.length > 0 ? about.join(" ") : undefined,
        "aria-invalid": error === undefined ? undefined : true,
      })}
      {hint !== undefined && (
        <div id={hintId} className="ui-hint">
          {hint}
        </div>
      )}
      {error !== undefined && (
        <Status kind="failed" role="alert" id={errorId}>
          {error}
        </Status>
      )}
    </div>
  );
}
