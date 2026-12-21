/**
 * The filled button, for the thing on a screen that writes. A screen has one
 * at most. `danger` is for one that cannot be taken back. Say `type="submit"`
 * for the one that sends a form.
 */
export function Button(props: { danger?: boolean } & Omit<React.ComponentProps<"button">, "className">) {
  const { danger = false, type = "button", ...rest } = props;
  return <button {...rest} type={type} className={danger ? "ui-button ui-danger" : "ui-button"} />;
}
