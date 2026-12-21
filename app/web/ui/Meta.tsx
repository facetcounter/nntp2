/** What the app says about a thing, on one line: who, when, and what else is true. */
export function Meta(props: Omit<React.ComponentProps<"p">, "className">) {
  return <p {...props} className="ui-meta" />;
}
