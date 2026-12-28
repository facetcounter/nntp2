import { PressButton, type Waits } from "./PressButton.tsx";

type Link = { href: string; bare?: boolean } & Omit<React.ComponentProps<"a">, "className">;
type Press = { href?: undefined; bare?: boolean } & Waits & Omit<React.ComponentProps<"button">, "className">;

/**
 * One control, drawn in square brackets. With `href` it is a link, and without
 * one it is a button. The style sheet draws the brackets, so leave them out of
 * the words. A `bare` one has none: it is an emoji, with or without a count,
 * which reads as a control without them. Give a button `busy` while the change
 * that it starts runs.
 */
export function Act(props: Link | Press) {
  if (props.href !== undefined) {
    const { children, bare = false, ...rest } = props;
    return (
      <a {...rest} className={bare ? "ui-act ui-bare" : "ui-act"}>
        {children}
      </a>
    );
  }
  const { bare = false, ...rest } = props;
  return <PressButton {...rest} className={bare ? "ui-act ui-bare" : "ui-act"} />;
}
