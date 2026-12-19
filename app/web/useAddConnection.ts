import { readingAddress } from "../../src/githubaddress.ts";
import type { Found } from "../types.ts";
import { useConnect, useFind } from "./queries.ts";
import { useConnectionLine } from "./useConnectionLine.ts";

/**
 * Adding the person in a connection line. A connection is published as it is
 * added, so the user sees the key first: with none in the line, `submit` only
 * reads it from their profile and fills it in. `onDone` is called once they are added.
 */
export function useAddConnection(start: string | undefined, onDone: () => void) {
  const fields = useConnectionLine(start);
  const { location, name, key, trust } = fields;
  const connect = useConnect();
  const look = useFind();
  const address = readingAddress(location);
  // What was read somewhere else says nothing about the address that is there now.
  const read = look.variables === address ? look : undefined;
  return {
    fields,
    /** Whether the key is there to check, and `submit` adds them. */
    hasKey: key !== "",
    looking: look.isPending,
    /** The form empties once they are added, so nothing may be typed in it until then. */
    saving: connect.isPending || connect.isSuccess,
    error: connect.error ?? read?.error ?? null,
    /** Why their profile could not be read, or why they cannot be added. */
    problem: read?.data?.found[0]?.problem,
    /**
     * Adds someone who was found, whose key the page shows beside the button.
     * What the boxes say about them goes along: the key that was given, your
     * name for them, and how well you know them.
     */
    add: (found: Found) => {
      const theirs = location === found.location;
      connect.mutate(
        {
          location: readingAddress(found.location),
          key: theirs && key !== "" ? key : found.publicKey!,
          ...(theirs && name ? { alias: name } : {}),
          ...(theirs && trust !== null ? { trust } : {}),
        },
        { onSuccess: onDone },
      );
    },
    submit: () => {
      if (key === "") {
        connect.reset();
        look.mutate(address, {
          onSuccess: ({ found: [found] }) => found !== undefined && fields.fill({ ...found, location }),
        });
        return;
      }
      connect.mutate(
        { location: address, ...(name ? { alias: name } : {}), key, ...(trust === null ? {} : { trust }) },
        { onSuccess: onDone },
      );
    },
  };
}
