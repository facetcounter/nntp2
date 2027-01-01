/** The box for what the user calls a guest. */
import { Field } from "./ui/Field.tsx";

/** What a label can be, as `LABEL` in `src/guests/host.ts` says, in the spelling that a browser takes. */
export const LABEL_PATTERN = "[A-Za-z0-9][A-Za-z0-9\\-]{0,31}";

/** Asks what the user calls a guest. */
export function LabelBox(props: {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  box?: React.Ref<HTMLInputElement>;
}) {
  const { value, onChange, readOnly = false, box } = props;
  return (
    <Field
      label="Label for the guest"
      hint="By which you know them in the list, such as brian. It is in the name of their key at the host, and at Amazon your guest can find it out."
    >
      {(control) => (
        <input
          {...control}
          ref={box}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          pattern={LABEL_PATTERN}
          title="At most 32 letters, digits and hyphens, and no hyphen first"
          readOnly={readOnly}
          required
        />
      )}
    </Field>
  );
}
