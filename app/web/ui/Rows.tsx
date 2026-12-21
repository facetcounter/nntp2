/** A list with a line between its rows. Its children are `Row`s. `ordered` is for one whose order says something. */
export function Rows(props: { ordered?: boolean } & Omit<React.ComponentProps<"ul">, "className" | "ref">) {
  const { ordered = false, ...rest } = props;
  const List = ordered ? "ol" : "ul";
  return <List {...rest} className="ui-rows" />;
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
