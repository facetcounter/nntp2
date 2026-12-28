/** A dot after the name of a page that a fetch brought something to. A screen reader says ", new". */
export function NewMark() {
  return (
    <>
      <span className="ui-new" aria-hidden="true" />
      <span className="unseen">, new</span>
    </>
  );
}
