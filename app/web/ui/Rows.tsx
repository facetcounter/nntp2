/** A list with a line between its rows. Its children are `Row`s. */
export function Rows(props: Omit<React.ComponentProps<"ul">, "className">) {
  return <ul {...props} className="ui-rows" />;
}

/** `start` and `end` are the two ends of its line, and `children` is what is under it. */
export function Row(
  props: { start: React.ReactNode; end?: React.ReactNode } & Omit<React.ComponentProps<"li">, "className">,
) {
  const { start, end, children, ...rest } = props;
  return (
    <li {...rest}>
      <div className="ui-row">
        <div className="ui-start">{start}</div>
        {end !== undefined && <div className="ui-end">{end}</div>}
      </div>
      {children}
    </li>
  );
}
