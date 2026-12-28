/** Choosing how large an image in a private post may be. */
import { LEAST_PRIVATE_IMAGE_BYTES, MAX_IMAGE_BYTES, PRIVATE_IMAGE_BYTES, sizeText } from "../../src/image.ts";
import { useLimitPrivateImages, useStatus } from "./queries.ts";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";

/** The sizes to choose from. The command takes any other between the first and the last. */
export const SIZES: readonly number[] = [
  LEAST_PRIVATE_IMAGE_BYTES,
  PRIVATE_IMAGE_BYTES,
  1_000_000,
  2_000_000,
  MAX_IMAGE_BYTES,
];

export function PrivateImageSize() {
  const { data: status } = useStatus();
  const limit = useLimitPrivateImages();
  if (status === undefined) return null;
  const now = status.privateImageBytes;
  // One that was chosen with the command is in the list too, or the page would show another.
  const sizes = SIZES.includes(now) ? SIZES : [...SIZES, now].sort((a, b) => a - b);
  return (
    <>
      <Field
        label="Largest image in a private post"
        hint="A larger one is made smaller before it is encrypted, and loses detail, transparency and any animation. Everyone who reads you copies each image. With a higher limit, anyone can tell more closely how large your private images are."
      >
        {(control) => (
          <select
            {...control}
            value={limit.isPending ? limit.variables : now}
            onChange={(e) => limit.mutate(Number(e.target.value))}
          >
            {sizes.map((bytes) => (
              <option key={bytes} value={bytes}>
                {sizeText(bytes)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <ErrorText error={limit.error} />
    </>
  );
}
