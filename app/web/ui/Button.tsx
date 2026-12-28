import { PressButton, type Waits } from "./PressButton.tsx";

/**
 * The filled button, for the thing on a screen that writes. A screen has one
 * at most. `danger` is for one that cannot be taken back. Say `type="submit"`
 * for the one that sends a form, and `busy` while the change that it starts runs.
 */
export function Button(props: { danger?: boolean } & Waits & Omit<React.ComponentProps<"button">, "className">) {
  const { danger = false, ...rest } = props;
  return <PressButton {...rest} className={danger ? "ui-button ui-danger" : "ui-button"} />;
}
