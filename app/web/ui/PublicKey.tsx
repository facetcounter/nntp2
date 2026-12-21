import { shortKey } from "../names.ts";

/** The start and end of a public key, with the whole key on hover, or all of it with `whole`. */
export function PublicKey({ id, whole = false }: { id: string; whole?: boolean }) {
  return (
    <code className="ui-key" title={id}>
      {whole ? id : shortKey(id)}
    </code>
  );
}
