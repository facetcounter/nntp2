/** Small pieces shared by the app's screens. */

/** The start and end of a public key, with the whole key on hover. */
export function PublicKey({ id }: { id: string }) {
  return (
    <code className="public-key" title={id}>
      {id.slice(0, 8)}…{id.slice(-4)}
    </code>
  );
}

export function when(iso: string): string {
  return new Date(iso).toLocaleString();
}
