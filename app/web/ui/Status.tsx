/** `done`, `waits` for the user, `failed`, or a `note` that is none of them. */
export type Kind = "done" | "waits" | "failed" | "note";

/**
 * How something stands: a sentence, with a sign and a stripe for its `kind`,
 * and in `action` the control that settles it. It is read out when it appears
 * only with a `role`. `ErrorText` and `Notice` give it one.
 */
export function Status(
  props: { kind: Kind; action?: React.ReactNode } & Omit<React.ComponentProps<"div">, "className">,
) {
  const { kind, action, children, ...rest } = props;
  return (
    <div {...rest} className={`ui-status ui-${kind}`}>
      <div className="ui-said">{children}</div>
      {action}
    </div>
  );
}
