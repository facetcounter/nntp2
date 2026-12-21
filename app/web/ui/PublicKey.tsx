import { shortKey } from "../names.ts";

/** The start and end of a public key, with the whole key on hover. */
export function PublicKey({ id }: { id: string }) {
  return (
    <code className="public-key" title={id}>
      {shortKey(id)}
    </code>
  );
}
