/** A table. One that is too wide scrolls by itself, and not the page. */
export function Table(props: Omit<React.ComponentProps<"table">, "className">) {
  return (
    <div className="ui-table">
      <table {...props} />
    </div>
  );
}
