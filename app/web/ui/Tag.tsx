/** A word in a thin edge, such as the kind of a post. */
export function Tag(props: Omit<React.ComponentProps<"span">, "className">) {
  return <span {...props} className="ui-tag" />;
}
