import { PublicKey } from "./ui/PublicKey.tsx";

/** What you call an author, or the start and end of their public key when you have no name for them. */
export function Author({ name, publicKey }: { name: string | undefined; publicKey: string }) {
  return name !== undefined ? <strong>{name}</strong> : <PublicKey id={publicKey} />;
}
