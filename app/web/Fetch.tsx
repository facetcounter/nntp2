import { lastFetched } from "./fetches.ts";
import { useConnections, useConnectionsBusy, useFetchAll, useFetching } from "./queries.ts";
import { Act } from "./ui/Act.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Time } from "./ui/Time.tsx";

/** Fetching, and when you last did. `Operations` shows how a fetch is going and how it came out. */
export function FetchBar() {
  const { data: list } = useConnections();
  const fetchAll = useFetchAll();
  const fetching = useFetching();
  const busy = useConnectionsBusy();
  const last = list && lastFetched(list);
  return (
    <div className="sync-line">
      <Act
        disabled={busy && !fetching}
        // Not `disabled`, which would take the focus away from who pressed it.
        aria-disabled={fetching}
        onClick={() => {
          if (!fetching) fetchAll.mutate();
        }}
      >
        {fetching ? "Fetching…" : "Fetch"}
      </Act>
      <Meta>
        {last === undefined ? (
          "Nothing fetched yet"
        ) : (
          <>
            Fetched <Time at={last} />
          </>
        )}
      </Meta>
    </div>
  );
}
