/**
 * What opens and closes a thing in a list, and is its title: `label`, with
 * `under` in a line under it. The sign before it says whether it is open.
 */
export function Fold(
  props: {
    open: boolean;
    onToggle: () => void;
    label: React.ReactNode;
    under?: React.ReactNode;
  } & Omit<React.ComponentProps<"button">, "className" | "type" | "onClick" | "children" | "aria-expanded">,
) {
  const { open, onToggle, label, under, ...rest } = props;
  return (
    <button {...rest} type="button" className="ui-fold" aria-expanded={open} onClick={onToggle}>
      <span aria-hidden="true">{open ? "▾" : "▸"}</span>
      <span>
        <strong>{label}</strong>
        {/* The space is for the name of the button, which would run the two together. */}
        {under !== undefined && (
          <>
            {" "}
            <small>{under}</small>
          </>
        )}
      </span>
    </button>
  );
}
