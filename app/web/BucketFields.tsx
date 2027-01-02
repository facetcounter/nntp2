/** The boxes for a bucket that exists, for when no list of them can be had, and the one for a region. */
import { useId } from "react";
import { ABOUT_HOST, type ConnectHost, REGION } from "../../src/connect/hosts.ts";
import { Field } from "./ui/Field.tsx";

interface Box {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly readOnly: boolean;
}

/** What the name of a bucket can be, as `BUCKET_NAME` in `src/guests/hosts.ts` says, in the spelling that a browser takes. */
export const BUCKET_PATTERN = "[A-Za-z0-9][A-Za-z0-9._\\-]*";

export function BucketBox({ value, onChange, readOnly }: Box) {
  return (
    <Field label="Name of the bucket">
      {(control) => (
        <input
          {...control}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          pattern={BUCKET_PATTERN}
          title="Letters, digits, dots, hyphens and underscores"
          readOnly={readOnly}
          required
        />
      )}
    </Field>
  );
}

/** Offers the regions of `host` that nntp2 knows, and takes any other. */
export function RegionBox({ host, value, onChange, readOnly }: Box & { readonly host: ConnectHost }) {
  const list = useId();
  const { regions } = ABOUT_HOST[host];
  return (
    <>
      <Field label="Region">
        {(control) => (
          <input
            {...control}
            list={list}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={regions[0]}
            pattern={REGION.source.slice(1, -1)}
            title="The short name of the region, in small letters, digits and hyphens"
            readOnly={readOnly}
            required
          />
        )}
      </Field>
      <datalist id={list}>
        {regions.map((one) => (
          <option key={one} value={one} />
        ))}
      </datalist>
    </>
  );
}
