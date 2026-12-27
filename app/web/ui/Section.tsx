/**
 * A part of a page: its label, a line after it, and its `actions` at the end of
 * the line. `under` is what is said about the label, straight under it. With `heading`, a ref, a script can move the focus to the label.
 */
export function Section(
  props: {
    label: React.ReactNode;
    level?: 2 | 3 | 4;
    actions?: React.ReactNode;
    under?: React.ReactNode;
    heading?: React.Ref<HTMLHeadingElement>;
  } & Omit<React.ComponentProps<"section">, "className">,
) {
  const { label, level = 2, actions, under, heading, children, ...rest } = props;
  const Heading = `h${level}` as const;
  return (
    <section {...rest} className="ui-section">
      <div className="ui-label">
        <Heading ref={heading} tabIndex={heading === undefined ? undefined : -1}>
          {label}
        </Heading>
        {actions}
      </div>
      {under}
      {children}
    </section>
  );
}
