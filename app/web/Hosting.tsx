import type { Status } from "../types.ts";
import { Place } from "./Place.tsx";
import { PAGES } from "./usePage.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Section } from "./ui/Section.tsx";

/** "Hosting and connecting": where you publish, with all that can be done to it, and the way to the people you read. */
export function Hosting({ status }: { status: Status }) {
  return (
    <>
      <Place status={status} />
      <Section label="Connections">
        <Hint>The people you read, where each of them publishes, and the form that adds one.</Hint>
        <Actions>
          <Act href={PAGES.connections}>Open your connections</Act>
        </Actions>
      </Section>
    </>
  );
}
