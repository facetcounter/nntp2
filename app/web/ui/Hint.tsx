/** A sentence of help, or of what comes of doing something. Quieter than what a person wrote. */
export function Hint(props: Omit<React.ComponentProps<"p">, "className">) {
  return <p {...props} className="ui-hint" />;
}
