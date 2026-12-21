/** Names and what each one is, in two columns. Its children are `Pair`s. */
export function KeyValue(props: Omit<React.ComponentProps<"dl">, "className">) {
  return <dl {...props} className="ui-key-value" />;
}

export function Pair({ name, children }: { name: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}
