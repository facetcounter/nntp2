type Link = { href: string } & Omit<React.ComponentProps<"a">, "className">;
type Press = { href?: undefined } & Omit<React.ComponentProps<"button">, "className">;

/**
 * One control, drawn in square brackets. With `href` it is a link, and without
 * one it is a button. The style sheet draws the brackets, so leave them out of
 * the words.
 */
export function Act(props: Link | Press) {
  if (props.href !== undefined) {
    const { children, ...rest } = props;
    return (
      <a {...rest} className="ui-act">
        {children}
      </a>
    );
  }
  const { type = "button", ...rest } = props;
  return <button {...rest} type={type} className="ui-act" />;
}
