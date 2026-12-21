/** A line of controls, each an `Act` or the one `Button`. It wraps. */
export function Actions(props: Omit<React.ComponentProps<"div">, "className">) {
  return <div {...props} className="ui-actions" />;
}
