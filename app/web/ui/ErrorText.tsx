import { Status } from "./Status.tsx";

/** What went wrong, read out when it appears. */
export function ErrorText({ error }: { error: Error | null }) {
  return error === null ? null : (
    <Status kind="failed" role="alert">
      {error.message}
    </Status>
  );
}
