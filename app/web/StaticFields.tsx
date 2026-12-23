/** The boxes for a bucket or a folder that a web server gives out, as the first step of setting up and a move ask for them. */
import type { InitRequest } from "./api.ts";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";

/** What was typed in the boxes. */
export interface StaticValue {
  readonly location: string;
  readonly kind: "bucket" | "folder";
  readonly bucket: {
    readonly endpoint: string;
    readonly region: string;
    readonly bucket: string;
    readonly prefix: string;
  };
  readonly publicRead: boolean;
  readonly directory: string;
}

export const NO_STATIC: StaticValue = {
  location: "",
  kind: "bucket",
  bucket: { endpoint: "", region: "", bucket: "", prefix: "" },
  publicRead: false,
  directory: "",
};

/** What `repository init` and `repository move` are given for `value`. */
export function staticRequest(value: StaticValue): InitRequest {
  const { bucket } = value;
  const where =
    value.kind === "folder"
      ? { directory: value.directory.trim() }
      : {
          endpoint: bucket.endpoint.trim(),
          region: bucket.region.trim(),
          bucket: bucket.bucket.trim(),
          ...(bucket.prefix.trim() === "" ? {} : { prefix: bucket.prefix.trim() }),
          ...(value.publicRead ? { publicRead: true } : {}),
        };
  return { location: value.location.trim(), ...where };
}

export function StaticFields({ value, onChange }: { value: StaticValue; onChange: (value: StaticValue) => void }) {
  const set = (change: Partial<StaticValue>) => onChange({ ...value, ...change });
  const text = (label: string, typed: string, put: (v: string) => void, placeholder: string, required = true) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          value={typed}
          onChange={(e) => put(e.target.value)}
          placeholder={placeholder}
          required={required}
        />
      )}
    </Field>
  );
  const of = (name: keyof StaticValue["bucket"]) => (v: string) => set({ bucket: { ...value.bucket, [name]: v } });
  return (
    <>
      {text("Address people read you at", value.location, (location) => set({ location }), "files+https://<address>/")}
      <Hint>
        It starts with <code>files+https://</code>, and is the address of the place your files are served from, with a
        CDN in front of it if you have one.
      </Hint>
      <Choices legend="Where your files are put" one>
        {(["bucket", "folder"] as const).map((k) => (
          <Choice key={k} chosen={value.kind === k} onChange={() => set({ kind: k })}>
            {k === "bucket" ? "A bucket, at a service that speaks the S3 protocol" : "A folder on this computer"}
          </Choice>
        ))}
      </Choices>
      {value.kind === "folder" ? (
        <>
          {text("Folder", value.directory, (directory) => set({ directory }), "/srv/www/nntp2")}
          <Hint>The whole path of a folder that is there already. It cannot be your content repository, or in it.</Hint>
        </>
      ) : (
        <>
          {text("Endpoint", value.bucket.endpoint, of("endpoint"), "https://<service address>")}
          {text("Region", value.bucket.region, of("region"), "auto")}
          {text("Bucket", value.bucket.bucket, of("bucket"), "<bucket>")}
          {text("Path in the bucket (optional)", value.bucket.prefix, of("prefix"), "nntp2/", false)}
          <Choice chosen={value.publicRead} onChange={(publicRead) => set({ publicRead })}>
            Make each file public as it is put there, for a service that cannot make a whole bucket public
          </Choice>
          <Hint>
            The key for the bucket goes in <code>.env</code>, as <code>NNTP2_S3_KEY_ID</code> and{" "}
            <code>NNTP2_S3_SECRET</code>. <code>.env.example</code> says what it must be allowed to do. This page never
            asks for it.
          </Hint>
        </>
      )}
    </>
  );
}
