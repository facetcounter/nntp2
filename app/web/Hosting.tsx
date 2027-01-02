import { useState } from "react";
import type { Status } from "../types.ts";
import { canMove, Place } from "./Place.tsx";
import { SharePlace } from "./SharePlace.tsx";
import { Tabbed } from "./ui/Tabbed.tsx";
import { useAskedToTestPlace } from "./usePage.ts";

/** "Publishing and hosting": where you publish, with all that can be done to it, and in a tab of its own the hosting of guests. */
export function Hosting({ status }: { status: Status }) {
  const [open, setOpen] = useState<"place" | "guests">("place");
  // The test that a link asks for is in the first tab, and takes the focus there.
  const asked = useAskedToTestPlace();
  if (asked && open !== "place") setOpen("place");
  return (
    <Tabbed
      label="Publishing and hosting"
      open={open}
      onOpen={setOpen}
      tabs={[
        { id: "place", name: "Where you publish", panel: <Place status={status} /> },
        {
          id: "guests",
          name: "Content hosting for guests",
          // In any bucket they have, wherever they publish themselves.
          panel: (
            <SharePlace
              own={status.destination?.shareable}
              shell={status.shell}
              canMove={canMove(status)}
              isOpen={open === "guests"}
            />
          ),
        },
      ]}
    />
  );
}
