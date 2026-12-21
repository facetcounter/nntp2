/** A word in a thin edge, such as the kind of a post. */
export function Tag({ children }: { children: React.ReactNode }) {
  return <span className="ui-tag">{children}</span>;
}
